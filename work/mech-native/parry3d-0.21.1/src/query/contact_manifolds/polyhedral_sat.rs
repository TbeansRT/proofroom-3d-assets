//! Full face and edge SAT for closed convex polyhedra. Work in the frame of
//! the first hull, in f64, so near-parallel support planes remain distinguishable.
use crate::math::{Isometry, Point, Real, Vector};
use crate::query::{ContactManifold, TrackedContact};
use crate::shape::{ConvexPolyhedron, PackedFeatureId as Id};
use alloc::vec::Vec;
use na::Vector3 as Vec3;

type V = Vec3<f64>;

fn real(v: V) -> Vector<Real> {
    Vector::new(v.x as Real, v.y as Real, v.z as Real)
}

struct Edge {
    id: u32,
    start: V,
    dir: V,
    left: V,
    right: V,
}

struct Poly<'a> {
    hull: Option<&'a ConvexPolyhedron>,
    p: Vec<V>,
    n: Vec<V>,
    edges: Vec<Edge>,
}

impl<'a> Poly<'a> {
    fn new(hull: &'a ConvexPolyhedron, pos: &na::Isometry3<f64>) -> Self {
        let p: Vec<V> = hull.points().iter().map(|v| (pos * v.cast::<f64>()).coords).collect();
        let n: Vec<V> = hull.faces().iter().map(|f| pos.rotation * f.normal.as_ref().cast::<f64>()).collect();
        let mut edges = Vec::with_capacity(hull.edges_adj_to_face().len()/2);
        // The old interior triangle diagonals can still carry triangle IDs.
        // Only edges in the surviving polygon boundaries index physical faces.
        let mut boundary = alloc::vec![false; hull.edges().len()];
        for f in hull.faces() {
            let first = f.first_vertex_or_edge as usize;
            for &id in &hull.edges_adj_to_face()[first..first + f.num_vertices_or_edges as usize] {
                boundary[id as usize] = true;
            }
        }
        for (id, edge) in hull.edges().iter().enumerate() {
            if !boundary[id] { continue; }
            if edge.faces[0] == edge.faces[1] {
                continue; // Internal diagonal of one planar face.
            }
            let start = p[edge.vertices[0] as usize];
            edges.push(Edge {
                id: id as u32,
                start,
                dir: p[edge.vertices[1] as usize] - start,
                left: n[edge.faces[0] as usize],
                right: n[edge.faces[1] as usize],
            });
        }
        Self { hull: Some(hull), p, n, edges }
    }

    // The two faces share the three physical boundary edges. This is a
    // zero-thickness triangle, with no extrusion or additional material.
    fn triangle(t: &crate::shape::Triangle) -> Option<Self> {
        let p = alloc::vec![t.a.cast::<f64>().coords,t.b.cast::<f64>().coords,t.c.cast::<f64>().coords];
        let n = (p[1]-p[0]).cross(&(p[2]-p[0])).try_normalize(0.0)?;
        let edges=(0..3usize).map(|i|Edge {
            id:i as u32, start:p[i], dir:p[(i+1)%3]-p[i], left:n, right:-n,
        }).collect();
        Some(Self { hull:None, p, n:alloc::vec![n,-n], edges })
    }

    fn min_projection(&self, axis: &V, start: &mut usize) -> f64 {
        if self.p.len() <= 32 {
            return self.p.iter().map(|p|p.dot(axis)).fold(f64::INFINITY,f64::min);
        }
        // A convex polytope has no non-global vertex minimum of a linear
        // functional. Reuse the previous extremum when changing axes.
        // After coplanar faces merge, an interior tessellation vertex
        // remains in the vertex buffer but has no incident support face.
        if self.hull.unwrap().vertices()[*start].num_adj_faces_or_edge == 0 {
            *start = self.hull.unwrap().vertices_adj_to_face()[0] as usize;
        }
        let mut minimum = self.p[*start].dot(axis);
        loop {
            let old = *start;
            for u in self.hull.unwrap().neighbors(old) {
                let dot = self.p[u].dot(axis);
                if dot < minimum {
                    minimum = dot;
                    *start = u;
                }
            }
            if old == *start { return minimum; }
        }
    }

    fn ids(&self, face: usize) -> &[u32] {
        if self.hull.is_none() { return if face==0 { &[0,1,2] } else { &[0,2,1] }; }
        let f = &self.hull.unwrap().faces()[face];
        let i = f.first_vertex_or_edge as usize;
        &self.hull.unwrap().vertices_adj_to_face()[i..i+f.num_vertices_or_edges as usize]
    }

    fn incident(&self, axis: V) -> usize {
        if self.hull.is_none() { return (self.n[0].dot(&axis)>0.0) as usize; }
        let deepest = self.p.iter().enumerate()
            .filter(|(i,_)| self.hull.unwrap().vertices()[*i].num_adj_faces_or_edge > 0)
            .min_by(|(_,a),(_,b)| a.dot(&axis).total_cmp(&b.dot(&axis))).unwrap().0;
        let v = &self.hull.unwrap().vertices()[deepest];
        let k = v.first_adj_face_or_edge as usize;
        self.hull.unwrap().faces_adj_to_vertex()[k..k+v.num_adj_faces_or_edge as usize].iter()
            .map(|&i| i as usize)
            .min_by(|&i,&j| self.n[i].dot(&axis).total_cmp(&self.n[j].dot(&axis))).unwrap()
    }

    fn adjacent(&self, edge: u32, axis: V) -> usize {
        if self.hull.is_none() { return (self.n[0].dot(&axis)<0.0) as usize; }
        let f = self.hull.unwrap().edges()[edge as usize].faces;
        let (a, b) = (f[0] as usize, f[1] as usize);
        if self.n[a].dot(&axis) >= self.n[b].dot(&axis) { a } else { b }
    }

    fn feature(&self, face: usize, p: V, eps2: f64) -> Id {
        let ids = self.ids(face);
        for &i in ids {
            if (p-self.p[i as usize]).norm_squared() <= eps2 {
                return Id::vertex(i);
            }
        }
        for (j, &i) in ids.iter().enumerate() {
            let a = self.p[i as usize];
            let e = self.p[ids[(j+1)%ids.len()] as usize]-a;
            if (p-a).cross(&e).norm_squared() <= eps2*e.norm_squared() {
                if self.hull.is_none() { return Id::edge(if face==0 { j as u32 } else { 2-j as u32 }); }
                let k = self.hull.unwrap().faces()[face].first_vertex_or_edge as usize;
                return Id::edge(self.hull.unwrap().edges_adj_to_face()[k+j]);
            }
        }
        Id::face(face as u32)
    }
}

enum Pair {
    Face(usize, bool),
    Edges(V, V, u32, u32),
}

struct Axis {
    gap: f64,
    normal: V,
    pair: Pair,
}

fn separating_axis(a: &Poly, b: &Poly, prediction: f64) -> Option<Axis> {
    let mut best = Axis { gap: f64::NEG_INFINITY, normal: V::zeros(), pair: Pair::Face(0,false) };
    for (reference, other, flip) in [(a,b,false), (b,a,true)] {
        let mut vertex = other.ids(0)[0] as usize;
        for (i, &n) in reference.n.iter().enumerate() {
            let plane = reference.p[reference.ids(i)[0] as usize].dot(&n);
            let gap = other.min_projection(&n,&mut vertex)-plane;
            if gap > prediction {
                return None;
            }
            if gap > best.gap {
                best = Axis { gap, normal: if flip { -n } else { n }, pair: Pair::Face(i,flip) };
            }
        }
    }
    // The witnesses of a competing edge contact must be at most this far
    // apart. This remains true after projection on the best face axis.
    let bound = prediction.max(-best.gap);
    let axis = best.normal;
    let upper = a.p.iter().map(|p|p.dot(&axis)).fold(f64::NEG_INFINITY,f64::max);
    let lower = b.p.iter().map(|p|p.dot(&axis)).fold(f64::INFINITY,f64::min);
    let nearby: Vec<_> = b.edges.iter().filter(|v| {
        v.start.dot(&axis)+v.dir.dot(&axis).min(0.0) <= upper+bound
    }).collect();
    for u in &a.edges {
        if u.start.dot(&axis)+u.dir.dot(&axis).max(0.0) < lower-bound { continue; }
        for v in &nearby {
            // A Minkowski edge pair can support a separating plane only when
            // both edge directions straddle the other edge's incident normals.
            let x = u.left.dot(&v.dir);
            if x*u.right.dot(&v.dir) >= 0.0 { continue; }
            let y = v.left.dot(&u.dir);
            if x*y <= 0.0 || y*v.right.dot(&u.dir) >= 0.0 { continue; }
            let cross = u.dir.cross(&v.dir);
            let d = cross.norm_squared();
            if d == 0.0 { continue; }
            let n = cross * (x.signum()/d.sqrt());
            let delta = v.start - u.start;
            let gap = n.dot(&delta);
            if gap <= best.gap { continue; }
            // A nearly parallel pair can satisfy the cone sign tests by
            // cancellation alone. Check the actual extrema on this axis.
            let hi = a.p.iter().map(|p|p.dot(&n)).fold(f64::NEG_INFINITY,f64::max);
            let lo = b.p.iter().map(|p|p.dot(&n)).fold(f64::INFINITY,f64::min);
            if lo-hi > prediction {
                return None;
            }
            if lo-hi <= best.gap { continue; }
            let eps = (Real::EPSILON as f64) * (lo.abs()+hi.abs()+u.dir.norm()+v.dir.norm());
            if gap-(lo-hi) > eps { continue; }
            let s = delta.cross(&v.dir).dot(&cross)/d;
            let t = delta.cross(&u.dir).dot(&cross)/d;
            if (0.0..=1.0).contains(&s) && (0.0..=1.0).contains(&t) {
                best = Axis { gap, normal:n, pair: Pair::Edges(
                    u.start+u.dir*s, v.start+v.dir*t, u.id, v.id,
                ) };
            }
        }
    }
    Some(best)
}

// Clip the complete incident polygon against the side planes of the reference
// face. A cap may have many more vertices than the four in PolygonalFeature.
fn clip(a: &Poly, ia: usize, b: &Poly, ib: usize, axis: V) -> Vec<V> {
    let ids = a.ids(ia);
    let mut polygon: Vec<V> = b.ids(ib).iter().map(|&i| b.p[i as usize]).collect();
    let mut out = Vec::new();
    for (j,&i) in ids.iter().enumerate() {
        let p = a.p[i as usize];
        let side = (a.p[ids[(j+1)%ids.len()] as usize]-p).cross(&axis);
        let Some(mut prev) = polygon.last().copied() else { break; };
        let mut d0 = side.dot(&(prev-p));
        for &next in &polygon {
            let d1 = side.dot(&(next-p));
            if d0*d1 < 0.0 {
                out.push(prev+(next-prev)*(d0/(d0-d1)));
            }
            if d1 <= 0.0 { out.push(next); }
            prev = next;
            d0 = d1;
        }
        core::mem::swap(&mut polygon, &mut out);
        out.clear();
    }
    polygon
}

fn contacts<M, D: Default + Copy>(
    pos: &Isometry<Real>, first: &ConvexPolyhedron, second: &ConvexPolyhedron,
    prediction: Real, manifold: &mut ContactManifold<M,D>,
) {
    let pos64 = pos.cast::<f64>();
    let a = Poly::new(first,&na::Isometry3::identity());
    let b = Poly::new(second,&pos64);
    solve(pos,&a,&b,false,prediction,manifold);
}

// Share the transformed hull over the mesh BVH candidates. Use the finite
// boundary of each actual triangle and all vertices of a clipped cap.
pub(crate) struct MeshHull<'a>(Poly<'a>);
impl<'a> MeshHull<'a> {
    pub(crate) fn new(b:&'a ConvexPolyhedron, pos:&Isometry<Real>) -> Self {
        Self(Poly::new(b,&pos.cast::<f64>()))
    }
    pub(crate) fn contact<M,D: Default+Copy>(&self,pos:&Isometry<Real>,
          tri:&crate::shape::Triangle,flipped:bool,prediction:Real,m:&mut ContactManifold<M,D>){
        if let Some(a)=Poly::triangle(tri) { solve(pos,&a,&self.0,flipped,prediction,m); }
        else { m.points.clear(); }
    }
}

fn solve<M,D: Default+Copy>(pos:&Isometry<Real>,a:&Poly,b:&Poly,swapped:bool,
                prediction:Real,manifold:&mut ContactManifold<M,D>){
    let pos64=pos.cast::<f64>();
    let old = core::mem::take(&mut manifold.points);
    let Some(best) = separating_axis(a,b,prediction as f64) else { return; };
    let mut push = |p: V, q: V, left, right, dist: f64| {
        let t=Point::from(real(p));
        let s=Point::from(real(pos64.inverse_transform_point(&na::Point3::from(q)).coords));
        let hit=if swapped {TrackedContact::new(s,t,right,left,dist as Real)}
            else {TrackedContact::new(t,s,left,right,dist as Real)};
        manifold.points.push(hit);
    };
    // With two slightly tilted broad faces, their deepest point can be an
    // edge crossing. Retain that witness and clip both supporting polygons
    // along the same normal, including every other in-range contact.
    let (r,s,ia,ib,n,flip) = match best.pair {
        Pair::Edges(_,_,i,j) => {
            let n = best.normal;
            (a, b, a.adjacent(i,n), b.adjacent(j,-n), n, false)
        }
        Pair::Face(i,flip) => {
            let (r,s) = if flip { (b,a) } else { (a,b) };
            (r, s, i, s.incident(r.n[i]), r.n[i], flip)
        }
    };
    let origin = r.p[r.ids(ia)[0] as usize];
    let eps2 = r.p.iter().chain(&s.p).map(V::norm_squared).fold(0.0,f64::max)
        * (Real::EPSILON as f64).powi(2);
    let mut found = false;
    let tilt = r.n[ia].dot(&n);
    if tilt > 0.0 && s.n[ib].dot(&n) < 0.0 {
        for q in clip(r,ia,s,ib,n) {
            let gap = r.n[ia].dot(&(q-origin))/tilt;
            if gap > prediction as f64 { continue; }
            let p = q - n*gap;
            if let Pair::Edges(x,y,i,j) = best.pair {
                if (x-p).norm_squared() <= eps2 && (y-q).norm_squared() <= eps2 {
                    if !found { push(x,y,Id::edge(i),Id::edge(j),best.gap); }
                    found = true;
                    continue;
                }
            }
            let left = r.feature(ia,p,eps2);
            let right = s.feature(ib,q,eps2);
            if flip { push(q,p,right,left,gap); } else { push(p,q,left,right,gap); }
        }
    }
    if !found {
        if let Pair::Edges(x,y,i,j) = best.pair {
            push(x,y,Id::edge(i),Id::edge(j),best.gap);
        }
    }
    manifold.local_n1 = real(best.normal);
    manifold.local_n2 = pos.inverse_transform_vector(&-manifold.local_n1);
    if swapped {core::mem::swap(&mut manifold.local_n1,&mut manifold.local_n2);}
    manifold.match_contacts(&old);
}

pub(crate) fn manifolds<M: Default, D: Default + Copy>(
    pos: &Isometry<Real>,
    a: &ConvexPolyhedron,
    b: &ConvexPolyhedron,
    prediction: Real,
    manifolds: &mut Vec<ContactManifold<M, D>>,
) {
    // Rapier indexes solver contacts by u8 within each manifold. Recombine
    // the full old feature set before matching to preserve warm-start data.
    const PAGE: usize = u8::MAX as usize + 1;
    if manifolds.is_empty() {
        manifolds.push(ContactManifold::new());
    }
    let (first, rest) = manifolds.split_first_mut().unwrap();
    for m in rest {
        first.points.append(&mut m.points);
    }
    contacts(pos, a, b, prediction, first);
    // A sequential solver sees a strong one-sided moment when it consumes
    // a large contact polygon in boundary order. Visit opposite intervals
    // of the *same* clipped boundary first, then subdivide every interval.
    let count = first.points.len();
    if count > 4 {
        let ring = core::mem::take(&mut first.points);
        first.points.reserve(count);
        first.points.push(ring[0]);
        let mut sectors = 1;
        while sectors < count {
            for i in 0..sectors {
                let k = i / 2 + (i % 2) * (sectors / 2);
                let vertex = |i: usize| (count as u64 * i as u64 / (2 * sectors) as u64) as usize;
                let left = vertex(2 * k);
                let right = vertex(2 * (k + 1));
                if right > left + 1 {
                    first.points.push(ring[vertex(2 * k + 1)]);
                }
            }
            sectors *= 2;
        }
    }
    if first.points.len() <= PAGE {
        manifolds.truncate(1);
        return;
    }
    let points = core::mem::take(&mut first.points);
    let (n1, n2) = (first.local_n1, first.local_n2);
    let chunks = points.chunks(PAGE);
    manifolds.resize_with(chunks.len(), ContactManifold::new);
    for (m, chunk) in manifolds.iter_mut().zip(chunks) {
        m.points.extend_from_slice(chunk);
        m.local_n1 = n1;
        m.local_n2 = n2;
    }
}
