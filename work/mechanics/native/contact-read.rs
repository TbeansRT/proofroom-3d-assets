// Read-only summary for the game diagnostics. Normal impulses are metered
// by the solver events. This reports the deepest *refreshed* finite witness.
// All manifolds are visited here instead of allocating a JS wrapper per face.
#[wasm_bindgen]
impl RawNarrowPhase {
    pub fn surface_contacts(&self) -> Vec<f64> {
        let mut result = Vec::new();
        for pair in self.0.contact_pairs() {
            let mut best = Real::INFINITY;
            let mut deepest = None;
            for m in &pair.manifolds {
                for p in &m.points {
                    if p.dist < best {
                        best = p.dist;
                        deepest = Some((m,p));
                    }
                }
            }
            if let Some((m,p)) = deepest {
                let a = utils::flat_handle(pair.collider1.0);
                let b = utils::flat_handle(pair.collider2.0);
                let (lo,hi,r,n) = if a < b {
                    (a,b,p.local_p1,m.data.normal)
                } else {
                    (b,a,p.local_p2,-m.data.normal)
                };
                result.extend_from_slice(&[lo, hi, best as f64, m.subshape1 as f64, m.subshape2 as f64,
                    r.x as f64,r.y as f64,r.z as f64,n.x as f64,n.y as f64,n.z as f64]);
            }
        }
        result
    }
}
