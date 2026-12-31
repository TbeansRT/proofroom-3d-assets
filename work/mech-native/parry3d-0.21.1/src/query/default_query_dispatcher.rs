use crate::math::{Isometry, Point, Real, Vector};
use crate::query::details::ShapeCastOptions;
use crate::query::{
    self, details::NonlinearShapeCastMode, ClosestPoints, Contact, NonlinearRigidMotion,
    QueryDispatcher, ShapeCastHit, Unsupported,
};
#[cfg(feature = "alloc")]
use crate::query::{
    contact_manifolds::{ContactManifoldsWorkspace, NormalConstraints},
    query_dispatcher::PersistentQueryDispatcher,
    ContactManifold,
};
use crate::shape::{HalfSpace, Segment, Shape, ShapeType};
#[cfg(feature = "alloc")]
use alloc::vec::Vec;

/// A dispatcher that exposes built-in queries
#[derive(Debug, Clone)]
pub struct DefaultQueryDispatcher;

impl QueryDispatcher for DefaultQueryDispatcher {
    fn intersection_test(
        &self,
        pos12: &Isometry<Real>,
        shape1: &dyn Shape,
        shape2: &dyn Shape,
    ) -> Result<bool, Unsupported> {
        if let (Some(b1), Some(b2)) = (shape1.as_ball(), shape2.as_ball()) {
            let p12 = Point::from(pos12.translation.vector);
            Ok(query::details::intersection_test_ball_ball(&p12, b1, b2))
        } else if let (Some(c1), Some(c2)) = (shape1.as_cuboid(), shape2.as_cuboid()) {
            Ok(query::details::intersection_test_cuboid_cuboid(
                pos12, c1, c2,
            ))
        } else if let (Some(t1), Some(c2)) = (shape1.as_triangle(), shape2.as_cuboid()) {
            Ok(query::details::intersection_test_triangle_cuboid(
                pos12, t1, c2,
            ))
        } else if let (Some(c1), Some(t2)) = (shape1.as_cuboid(), shape2.as_triangle()) {
            Ok(query::details::intersection_test_cuboid_triangle(
                pos12, c1, t2,
            ))
        } else if let Some(b1) = shape1.as_ball() {
            Ok(query::details::intersection_test_ball_point_query(
                pos12, b1, shape2,
            ))
        } else if let Some(b2) = shape2.as_ball() {
            Ok(query::details::intersection_test_point_query_ball(
                pos12, shape1, b2,
            ))
        } else if let (Some(p1), Some(s2)) =
            (shape1.as_shape::<HalfSpace>(), shape2.as_support_map())
        {
            Ok(query::details::intersection_test_halfspace_support_map(
                pos12, p1, s2,
            ))
        } else if let (Some(s1), Some(p2)) =
            (shape1.as_support_map(), shape2.as_shape::<HalfSpace>())
        {
            Ok(query::details::intersection_test_support_map_halfspace(
                pos12, s1, p2,
            ))
        } else if let (Some(s1), Some(s2)) = (shape1.as_support_map(), shape2.as_support_map()) {
            Ok(query::details::intersection_test_support_map_support_map(
                pos12, s1, s2,
            ))
        } else {
            #[cfg(feature = "alloc")]
            if let Some(c1) = shape1.as_composite_shape() {
                return Ok(query::details::intersection_test_composite_shape_shape(
                    self, pos12, c1, shape2,
                ));
            } else if let Some(c2) = shape2.as_composite_shape() {
                return Ok(query::details::intersection_test_shape_composite_shape(
                    self, pos12, shape1, c2,
                ));
            } else if let Some(v1) = shape1.as_voxels() {
                return Ok(query::details::intersection_test_voxels_shape(
                    self, pos12, v1, shape2,
                ));
            } else if let Some(v2) = shape2.as_voxels() {
                return Ok(query::details::intersection_test_shape_voxels(
                    self, pos12, shape1, v2,
                ));
            }

            Err(Unsupported)
        }
    }

    /// Computes the minimum distance separating two shapes.
    ///
    /// Returns `0.0` if the objects are touching or penetrating.
    fn distance(
        &self,
        pos12: &Isometry<Real>,
        shape1: &dyn Shape,
        shape2: &dyn Shape,
    ) -> Result<Real, Unsupported> {
        let ball1 = shape1.as_ball();
        let ball2 = shape2.as_ball();

        if let (Some(b1), Some(b2)) = (ball1, ball2) {
            let p2 = Point::from(pos12.translation.vector);
            Ok(query::details::distance_ball_ball(b1, &p2, b2))
        } else if let (Some(b1), true) = (ball1, shape2.is_convex()) {
            Ok(query::details::distance_ball_convex_polyhedron(
                pos12, b1, shape2,
            ))
        } else if let (true, Some(b2)) = (shape1.is_convex(), ball2) {
            Ok(query::details::distance_convex_polyhedron_ball(
                pos12, shape1, b2,
            ))
        } else if let (Some(c1), Some(c2)) = (shape1.as_cuboid(), shape2.as_cuboid()) {
            Ok(query::details::distance_cuboid_cuboid(pos12, c1, c2))
        } else if let (Some(s1), Some(s2)) = (shape1.as_segment(), shape2.as_segment()) {
            Ok(query::details::distance_segment_segment(pos12, s1, s2))
        } else if let (Some(p1), Some(s2)) =
            (shape1.as_shape::<HalfSpace>(), shape2.as_support_map())
        {
            Ok(query::details::distance_halfspace_support_map(
                pos12, p1, s2,
            ))
        } else if let (Some(s1), Some(p2)) =
            (shape1.as_support_map(), shape2.as_shape::<HalfSpace>())
        {
            Ok(query::details::distance_support_map_halfspace(
                pos12, s1, p2,
            ))
        } else if let (Some(s1), Some(s2)) = (shape1.as_support_map(), shape2.as_support_map()) {
            Ok(query::details::distance_support_map_support_map(
                pos12, s1, s2,
            ))
        } else {
            #[cfg(feature = "alloc")]
            if let Some(c1) = shape1.as_composite_shape() {
                return Ok(query::details::distance_composite_shape_shape(
                    self, pos12, c1, shape2,
                ));
            } else if let Some(c2) = shape2.as_composite_shape() {
                return Ok(query::details::distance_shape_composite_shape(
                    self, pos12, shape1, c2,
                ));
            }

            Err(Unsupported)
        }
    }

    fn contact(
        &self,
        pos12: &Isometry<Real>,
        shape1: &dyn Shape,
        shape2: &dyn Shape,
        prediction: Real,
    ) -> Result<Option<Contact>, Unsupported> {
        let ball1 = shape1.as_ball();
        let ball2 = shape2.as_ball();

        if let (Some(b1), Some(b2)) = (ball1, ball2) {
            Ok(query::details::contact_ball_ball(pos12, b1, b2, prediction))
        // } else if let (Some(c1), Some(c2)) = (shape1.as_cuboid(), shape2.as_cuboid()) {
        //     Ok(query::details::contact_cuboid_cuboid(
        //         pos12, c1, c2, prediction,
        //     ))
        } else if let (Some(p1), Some(s2)) =
            (shape1.as_shape::<HalfSpace>(), shape2.as_support_map())
        {
            Ok(query::details::contact_halfspace_support_map(
                pos12, p1, s2, prediction,
            ))
        } else if let (Some(s1), Some(p2)) =
            (shape1.as_support_map(), shape2.as_shape::<HalfSpace>())
        {
            Ok(query::details::contact_support_map_halfspace(
                pos12, s1, p2, prediction,
            ))
        } else if let (Some(b1), true) = (ball1, shape2.is_convex()) {
            Ok(query::details::contact_ball_convex_polyhedron(
                pos12, b1, shape2, prediction,
            ))
        } else if let (true, Some(b2)) = (shape1.is_convex(), ball2) {
            Ok(query::details::contact_convex_polyhedron_ball(
                pos12, shape1, b2, prediction,
            ))
        } else {
            #[cfg(feature = "alloc")]
            if let (Some(s1), Some(s2)) = (shape1.as_support_map(), shape2.as_support_map()) {
                return Ok(query::details::contact_support_map_support_map(
                    pos12, s1, s2, prediction,
                ));
            } else if let Some(c1) = shape1.as_composite_shape() {
                return Ok(query::details::contact_composite_shape_shape(
                    self, pos12, c1, shape2, prediction,
                ));
            } else if let Some(c2) = shape2.as_composite_shape() {
                return Ok(query::details::contact_shape_composite_shape(
                    self, pos12, shape1, c2, prediction,
                ));
            }

            Err(Unsupported)
        }
    }

    fn closest_points(
        &self,
        pos12: &Isometry<Real>,
        shape1: &dyn Shape,
        shape2: &dyn Shape,
        max_dist: Real,
    ) -> Result<ClosestPoints, Unsupported> {
        let ball1 = shape1.as_ball();
        let ball2 = shape2.as_ball();

        if let (Some(b1), Some(b2)) = (ball1, ball2) {
            Ok(query::details::closest_points_ball_ball(
                pos12, b1, b2, max_dist,
            ))
        } else if let (Some(b1), true) = (ball1, shape2.is_convex()) {
            Ok(query::details::closest_points_ball_convex_polyhedron(
                pos12, b1, shape2, max_dist,
            ))
        } else if let (true, Some(b2)) = (shape1.is_convex(), ball2) {
            Ok(query::details::closest_points_convex_polyhedron_ball(
                pos12, shape1, b2, max_dist,
            ))
        } else if let (Some(s1), Some(s2)) =
            (shape1.as_shape::<Segment>(), shape2.as_shape::<Segment>())
        {
            Ok(query::details::closest_points_segment_segment(
                pos12, s1, s2, max_dist,
            ))
        // } else if let (Some(c1), Some(c2)) = (shape1.as_cuboid(), shape2.as_cuboid()) {
        //     Ok(query::details::closest_points_cuboid_cuboid(
        //         pos12, c1, c2, max_dist,
        //     ))
        } else if let (Some(s1), Some(s2)) = (shape1.as_segment(), shape2.as_segment()) {
            Ok(query::details::closest_points_segment_segment(
                pos12, s1, s2, max_dist,
            ))
        // } else if let (Some(c1), Some(t2)) = (shape1.as_cuboid(), shape2.as_triangle()) {
        //     Ok(query::details::closest_points_cuboid_triangle(
        //         pos12, c1, t2, max_dist,
        //     ))
        } else if let (Some(t1), Some(c2)) = (shape1.as_triangle(), shape2.as_cuboid()) {
            Ok(query::details::closest_points_triangle_cuboid(
                pos12, t1, c2, max_dist,
            ))
        } else if let (Some(p1), Some(s2)) =
            (shape1.as_shape::<HalfSpace>(), shape2.as_support_map())
        {
            Ok(query::details::closest_points_halfspace_support_map(
                pos12, p1, s2, max_dist,
            ))
        } else if let (Some(s1), Some(p2)) =
            (shape1.as_support_map(), shape2.as_shape::<HalfSpace>())
        {
            Ok(query::details::closest_points_support_map_halfspace(
                pos12, s1, p2, max_dist,
            ))
        } else if let (Some(s1), Some(s2)) = (shape1.as_support_map(), shape2.as_support_map()) {
            Ok(query::details::closest_points_support_map_support_map(
                pos12, s1, s2, max_dist,
            ))
        } else {
            #[cfg(feature = "alloc")]
            if let Some(c1) = shape1.as_composite_shape() {
                return Ok(query::details::closest_points_composite_shape_shape(
                    self, pos12, c1, shape2, max_dist,
                ));
            } else if let Some(c2) = shape2.as_composite_shape() {
                return Ok(query::details::closest_points_shape_composite_shape(
                    self, pos12, shape1, c2, max_dist,
                ));
            }

            Err(Unsupported)
        }
    }

    fn cast_shapes(
        &self,
        pos12: &Isometry<Real>,
        local_vel12: &Vector<Real>,
        shape1: &dyn Shape,
        shape2: &dyn Shape,
        options: ShapeCastOptions,
    ) -> Result<Option<ShapeCastHit>, Unsupported> {
        if let (Some(b1), Some(b2)) = (shape1.as_ball(), shape2.as_ball()) {
            Ok(query::details::cast_shapes_ball_ball(
                pos12,
                local_vel12,
                b1,
                b2,
                options,
            ))
        } else if let (Some(p1), Some(s2)) =
            (shape1.as_shape::<HalfSpace>(), shape2.as_support_map())
        {
            Ok(query::details::cast_shapes_halfspace_support_map(
                pos12,
                local_vel12,
                p1,
                s2,
                options,
            ))
        } else if let (Some(s1), Some(p2)) =
            (shape1.as_support_map(), shape2.as_shape::<HalfSpace>())
        {
            Ok(query::details::cast_shapes_support_map_halfspace(
                pos12,
                local_vel12,
                s1,
                p2,
                options,
            ))
        } else {
            #[cfg(feature = "alloc")]
            if let Some(heightfield1) = shape1.as_heightfield() {
                return query::details::cast_shapes_heightfield_shape(
                    self,
                    pos12,
                    local_vel12,
                    heightfield1,
                    shape2,
                    options,
                );
            } else if let Some(heightfield2) = shape2.as_heightfield() {
                return query::details::cast_shapes_shape_heightfield(
                    self,
                    pos12,
                    local_vel12,
                    shape1,
                    heightfield2,
                    options,
                );
            } else if let (Some(s1), Some(s2)) = (shape1.as_support_map(), shape2.as_support_map())
            {
                return Ok(query::details::cast_shapes_support_map_support_map(
                    pos12,
                    local_vel12,
                    s1,
                    s2,
                    options,
                ));
            } else if let Some(c1) = shape1.as_composite_shape() {
                return Ok(query::details::cast_shapes_composite_shape_shape(
                    self,
                    pos12,
                    local_vel12,
                    c1,
                    shape2,
                    options,
                ));
            } else if let Some(c2) = shape2.as_composite_shape() {
                return Ok(query::details::cast_shapes_shape_composite_shape(
                    self,
                    pos12,
                    local_vel12,
                    shape1,
                    c2,
                    options,
                ));
            } else if let Some(v1) = shape1.as_voxels() {
                return Ok(query::details::cast_shapes_voxels_shape(
                    self,
                    pos12,
                    local_vel12,
                    v1,
                    shape2,
                    options,
                ));
            } else if let Some(v2) = shape2.as_voxels() {
                return Ok(query::details::cast_shapes_shape_voxels(
                    self,
                    pos12,
                    local_vel12,
                    shape1,
                    v2,
                    options,
                ));
            }

            Err(Unsupported)
        }
    }

    fn cast_shapes_nonlinear(
        &self,
        motion1: &NonlinearRigidMotion,
        shape1: &dyn Shape,
        motion2: &NonlinearRigidMotion,
        shape2: &dyn Shape,
        start_time: Real,
        end_time: Real,
        stop_at_penetration: bool,
    ) -> Result<Option<ShapeCastHit>, Unsupported> {
        if let (Some(sm1), Some(sm2)) = (shape1.as_support_map(), shape2.as_support_map()) {
            let mode = if stop_at_penetration {
                NonlinearShapeCastMode::StopAtPenetration
            } else {
                NonlinearShapeCastMode::directional_toi(shape1, shape2)
            };

            Ok(
                query::details::cast_shapes_nonlinear_support_map_support_map(
                    self, motion1, sm1, shape1, motion2, sm2, shape2, start_time, end_time, mode,
                ),
            )
        } else {
            #[cfg(feature = "alloc")]
            if let Some(c1) = shape1.as_composite_shape() {
                return Ok(query::details::cast_shapes_nonlinear_composite_shape_shape(
                    self,
                    motion1,
                    c1,
                    motion2,
                    shape2,
                    start_time,
                    end_time,
                    stop_at_penetration,
                ));
            } else if let Some(c2) = shape2.as_composite_shape() {
                return Ok(query::details::cast_shapes_nonlinear_shape_composite_shape(
                    self,
                    motion1,
                    shape1,
                    motion2,
                    c2,
                    start_time,
                    end_time,
                    stop_at_penetration,
                ));
            } else if let Some(c1) = shape1.as_voxels() {
                return Ok(query::details::cast_shapes_nonlinear_voxels_shape(
                    self,
                    motion1,
                    c1,
                    motion2,
                    shape2,
                    start_time,
                    end_time,
                    stop_at_penetration,
                ));
            } else if let Some(c2) = shape2.as_voxels() {
                return Ok(query::details::cast_shapes_nonlinear_shape_voxels(
                    self,
                    motion1,
                    shape1,
                    motion2,
                    c2,
                    start_time,
                    end_time,
                    stop_at_penetration,
                ));
            }
            /* } else if let (Some(p1), Some(s2)) = (shape1.as_shape::<HalfSpace>(), shape2.as_support_map()) {
            //        query::details::cast_shapes_nonlinear_halfspace_support_map(m1, vel1, p1, m2, vel2, s2)
                    unimplemented!()
                } else if let (Some(s1), Some(p2)) = (shape1.as_support_map(), shape2.as_shape::<HalfSpace>()) {
            //        query::details::cast_shapes_nonlinear_support_map_halfspace(m1, vel1, s1, m2, vel2, p2)
                    unimplemented!() */

            Err(Unsupported)
        }
    }
}

#[cfg(feature = "alloc")]
impl<ManifoldData, ContactData> PersistentQueryDispatcher<ManifoldData, ContactData>
    for DefaultQueryDispatcher
where
    ManifoldData: Default + Clone,
    ContactData: Default + Copy,
{
    fn contact_manifolds(
        &self,
        pos12: &Isometry<Real>,
        shape1: &dyn Shape,
        shape2: &dyn Shape,
        prediction: Real,
        manifolds: &mut Vec<ContactManifold<ManifoldData, ContactData>>,
        workspace: &mut Option<ContactManifoldsWorkspace>,
    ) -> Result<(), Unsupported> {
        use crate::query::contact_manifolds::*;

        let composite1 = shape1.as_composite_shape();
        let composite2 = shape2.as_composite_shape();

        if let (Some(composite1), Some(composite2)) = (composite1, composite2) {
            contact_manifolds_composite_shape_composite_shape(
                self, pos12, composite1, composite2, prediction, manifolds, workspace,
            );

            return Ok(());
        }

        match (shape1.shape_type(), shape2.shape_type()) {
            #[cfg(feature = "dim3")]
            (ShapeType::ConvexPolyhedron, ShapeType::ConvexPolyhedron) => {
                polyhedral_sat::manifolds(
                    pos12,
                    shape1.as_convex_polyhedron().unwrap(),
                    shape2.as_convex_polyhedron().unwrap(),
                    prediction,
                    manifolds,
                )
            }
            (ShapeType::TriMesh, _) | (_, ShapeType::TriMesh) => {
                contact_manifolds_trimesh_shape_shapes(
                    self, pos12, shape1, shape2, prediction, manifolds, workspace,
                );
            }
            (ShapeType::HeightField, _) => {
                if let Some(composite2) = composite2 {
                    contact_manifolds_heightfield_composite_shape(
                        self,
                        pos12,
                        &pos12.inverse(),
                        shape1.as_heightfield().unwrap(),
                        composite2,
                        prediction,
                        manifolds,
                        workspace,
                        false,
                    )
                } else {
                    contact_manifolds_heightfield_shape_shapes(
                        self, pos12, shape1, shape2, prediction, manifolds, workspace,
                    );
                }
            }
            (_, ShapeType::HeightField) => {
                if let Some(composite1) = composite1 {
                    contact_manifolds_heightfield_composite_shape(
                        self,
                        &pos12.inverse(),
                        pos12,
                        shape2.as_heightfield().unwrap(),
                        composite1,
                        prediction,
                        manifolds,
                        workspace,
                        true,
                    )
                } else {
                    contact_manifolds_heightfield_shape_shapes(
                        self, pos12, shape1, shape2, prediction, manifolds, workspace,
                    );
                }
            }
            (ShapeType::Voxels, ShapeType::Voxels) => contact_manifolds_voxels_voxels_shapes(
                self, pos12, shape1, shape2, prediction, manifolds, workspace,
            ),
            (ShapeType::Voxels, ShapeType::Ball) | (ShapeType::Ball, ShapeType::Voxels) => {
                contact_manifolds_voxels_ball_shapes(pos12, shape1, shape2, prediction, manifolds)
            }
            (ShapeType::Voxels, _) | (_, ShapeType::Voxels) => {
                if composite1.is_some() || composite2.is_some() {
                    contact_manifolds_voxels_composite_shape_shapes(
                        self, pos12, shape1, shape2, prediction, manifolds, workspace,
                    )
                } else {
                    contact_manifolds_voxels_shape_shapes(
                        self, pos12, shape1, shape2, prediction, manifolds, workspace,
                    )
                }
            }
            _ => {
                if let Some(composite1) = composite1 {
                    contact_manifolds_composite_shape_shape(
                        self, pos12, composite1, shape2, prediction, manifolds, workspace, false,
                    );
                } else if let Some(composite2) = composite2 {
                    contact_manifolds_composite_shape_shape(
                        self,
                        &pos12.inverse(),
                        composite2,
                        shape1,
                        prediction,
                        manifolds,
                        workspace,
                        true,
                    );
                } else {
                    if manifolds.is_empty() {
                        manifolds.push(ContactManifold::new());
                    }

                    return self.contact_manifold_convex_convex(
                        pos12,
                        shape1,
                        shape2,
                        None,
                        None,
                        prediction,
                        &mut manifolds[0],
                    );
                }
            }
        }

        Ok(())
    }

    fn contact_manifold_convex_convex(
        &self,
        pos12: &Isometry<Real>,
        shape1: &dyn Shape,
        shape2: &dyn Shape,
        normal_constraints1: Option<&dyn NormalConstraints>,
        normal_constraints2: Option<&dyn NormalConstraints>,
        prediction: Real,
        manifold: &mut ContactManifold<ManifoldData, ContactData>,
    ) -> Result<(), Unsupported> {
        use crate::query::contact_manifolds::*;

        match (shape1.shape_type(), shape2.shape_type()) {
            (ShapeType::Ball, ShapeType::Ball) => {
                contact_manifold_ball_ball_shapes(pos12, shape1, shape2, prediction, manifold)
            }
            (ShapeType::Cuboid, ShapeType::Cuboid) =>
                contact_manifold_cuboid_cuboid_shapes(pos12, shape1, shape2, prediction, manifold)
            ,
            // (ShapeType::Polygon, ShapeType::Polygon) => (
            //     PrimitiveContactGenerator {
            //         generate_contacts: super::generate_contacts_polygon_polygon,
            //         ..PrimitiveContactGenerator::default()
            //     },
            //     None,
            // ),
            (ShapeType::Capsule, ShapeType::Capsule) => {
                contact_manifold_capsule_capsule_shapes(pos12, shape1, shape2, prediction, manifold)
            }
            (_, ShapeType::Ball) | (ShapeType::Ball, _) => {
                contact_manifold_convex_ball_shapes(pos12, shape1, shape2, normal_constraints1, normal_constraints2, prediction, manifold)
            }
            // (ShapeType::Capsule, ShapeType::Cuboid) | (ShapeType::Cuboid, ShapeType::Capsule) =>
            //     contact_manifold_cuboid_capsule_shapes(pos12, shape1, shape2, prediction, manifold),
            (ShapeType::Triangle, ShapeType::Cuboid) | (ShapeType::Cuboid, ShapeType::Triangle) => {
                contact_manifold_cuboid_triangle_shapes(pos12, shape1, shape2, normal_constraints1, normal_constraints2,  prediction, manifold)
            }
            (ShapeType::HalfSpace, _) => {
                if let Some((pfm2, border_radius2)) = shape2.as_polygonal_feature_map() {
                    contact_manifold_halfspace_pfm(
                        pos12,
                        shape1.as_halfspace().unwrap(),
                        pfm2,
                        border_radius2,
                        prediction,
                        manifold,
                        false
                    )
                } else {
                    return Err(Unsupported)
                }
            }
            (_, ShapeType::HalfSpace) => {
                if let Some((pfm1, border_radius1)) = shape1.as_polygonal_feature_map() {
                    contact_manifold_halfspace_pfm(
                        &pos12.inverse(),
                        shape2.as_halfspace().unwrap(),
                        pfm1,
                        border_radius1,
                        prediction,
                        manifold,
                        true
                    )
                } else {
                    return Err(Unsupported)
                }
            }
            _ => {
                if let (Some(pfm1), Some(pfm2)) = (
                    shape1.as_polygonal_feature_map(),
                    shape2.as_polygonal_feature_map(),
                ) {
                    contact_manifold_pfm_pfm(
                        pos12, pfm1.0, pfm1.1, normal_constraints1, pfm2.0, pfm2.1, normal_constraints2, prediction, manifold,
                    );
                    #[cfg(feature = "dim3")]
                    check_face_axis(pos12,shape1,shape2,normal_constraints1,normal_constraints2,prediction,manifold);
                } else {
                    return Err(Unsupported);
                }
            }
        }

        Ok(())
    }
}

// A face is a certified support plane of a triangle. Both of its normal
// orientations are candidates. If the deepest witness is below the
// separation of two actual parallel support planes, it is not a minimum
// translation. Reclip the support features in that frame, keeping the same
// contact prediction range, geometry and normal constraints.
#[cfg(all(feature = "dim3", feature = "alloc"))]
fn check_face_axis<M: Default, D: Copy + Default>(
    pos: &Isometry<Real>, a: &dyn Shape, b: &dyn Shape,
    ca: Option<&dyn NormalConstraints>, cb: Option<&dyn NormalConstraints>,
    prediction: Real, hits: &mut ContactManifold<M, D>,
) {
    use crate::query::contact_manifolds::NormalConstraintsPair;
    use crate::shape::{PolygonalFeature, SupportMap};
    use na::Unit;
    if hits.points.is_empty() || !(a.as_triangle().is_some() || b.as_triangle().is_some()) { return; }
    let eps = Real::EPSILON * 32.0 * (1.0 + pos.translation.vector.amax());
    let Some(worst) = hits.points.iter().map(|p|p.dist).reduce(Real::min) else {return};
    // At a near-coplanar contact, GJK may choose the back of one
    // triangle even though the other triangle lies in its front
    // half-space. Orient the same witnesses from the support intervals.
    // At a tie between parallel planes require opposite windings.
    if let (Some(left),Some(right))=(a.as_triangle(), b.as_triangle()) {
        if let (Some(u),Some(v))=(left.normal(),right.normal()){
            let m=pos.rotation * *v;
            let face=if hits.local_n1.dot(&u) < -crate::utils::COS_1_DEGREES {
                Some(u)
            }else if hits.local_n2.dot(&v) < -crate::utils::COS_1_DEGREES {
                Some(Unit::new_unchecked(-m))
            }else{None};
            if let Some(n)=face {
                let q=pos.inverse_transform_unit_vector(&-n);
                let gap=n.dot(&(pos * right.local_support_point_toward(&q)-left.local_support_point_toward(&n)));
                let span=n.dot(&(pos * right.local_support_point_toward(&-q)-left.local_support_point_toward(&-n)));
                if gap>=-eps && gap<=prediction+eps && (span>eps || u.dot(&m) < -crate::utils::COS_1_DEGREES) {
                    for p in &mut hits.points {
                        p.dist=n.dot(&(pos*p.local_p2-p.local_p1));
                        p.data=D::default();
                    }
                    hits.local_n1=*n;
                    hits.local_n2=*q;
                    return;
                }
            }
        }
    }
    // A witness strictly inside a flat triangle has a unique normal
    // direction. At a grazing edge of the opposing mesh a vertex
    // pseudo-normal alone cannot tilt that plane. Confirm both support
    // intervals before selecting its frame, even for a shallow contact.
    let interior = |tri: &crate::shape::Triangle, p: Point<Real>, n: Vector<Real>, side:Option<&dyn NormalConstraints>| {
        let edge = [tri.b-tri.a,tri.c-tri.b,tri.a-tri.c];
        let pts = [tri.a,tri.b,tri.c];
        let mut seam=false;
        for i in 0..3 {
            let d=edge[i].cross(&(p-pts[i])).dot(&n);
            let band=eps*edge[i].norm();
            if d<=band {
                if d < -band || seam || !side.is_some_and(|s| s.planar_edge(i)){return false;}
                seam=true;
            }
        }
        true
    };
    let mut surface = None;
    if let Some(tri) = a.as_triangle() {
        if let Some(n)=tri.normal(){
            let cosine=n.dot(&hits.local_n1);
            if cosine.abs()<crate::utils::COS_1_DEGREES && hits.points.iter().any(|p|interior(tri,p.local_p1,*n,ca)) {
                surface=Some(if cosine>0.0{n}else{-n});
            }
        }
    }
    if surface.is_none(){
        if let Some(tri) = b.as_triangle() {
            if let Some(n)=tri.normal(){
                let cosine=n.dot(&hits.local_n2);
                if cosine.abs()<crate::utils::COS_1_DEGREES && hits.points.iter().any(|p|interior(tri,p.local_p2,*n,cb)) {
                    surface=Some(Unit::new_unchecked(pos.rotation*if cosine>0.0{-*n}else{*n}));
                }
            }
        }
    }
    if worst >= -eps && surface.is_none() {return;}
    let (Some((pa,0.0)),Some((pb,0.0))) = (a.as_polygonal_feature_map(), b.as_polygonal_feature_map()) else {return};
    let mut best = worst + eps;
    if let Some(normal)=surface {
        let inverse=pos.inverse_transform_unit_vector(&-normal);
        let gap=normal.dot(&(pos*pb.local_support_point_toward(&inverse)-pa.local_support_point_toward(&normal)));
        if gap>=worst-eps && gap<=prediction+eps {
            best=gap-eps;
        }else{
            surface=None;
        }
    }
    if worst>=-eps && surface.is_none(){return;}
    let mut axis = None;
    let mut test = |n: Unit<Vector<Real>>| {
        let v = pos.inverse_transform_unit_vector(&-n);
        let d = n.dot(&(pos * pb.local_support_point_toward(&v) - pa.local_support_point_toward(&n)));
        let tie = if surface.is_some() && axis.is_some() {eps}else{0.0};
        if d > best+tie {
            best = d;
            axis = Some((n,v));
        }
    };
    // A witness inside a face has a unique normal. A cross product
    // through its opposing vertex can numerically tie this support
    // plane. Another axis must improve it beyond transform roundoff.
    if let Some(n)=surface {test(n);}
    if let Some(n) = a.as_triangle().and_then(|s|s.normal()) {
        test(n);test(-n);
    }
    if let Some(n) = b.as_triangle().and_then(|s|s.normal()) {
        let n = Unit::new_unchecked(pos.rotation * *n);
        test(n);test(-n);
    }
    if let (Some(left),Some(right))=(a.as_triangle(),b.as_triangle()){
        let right=right.transformed(pos);
        let l=[left.b-left.a,left.c-left.b,left.a-left.c];
        let r=[right.b-right.a,right.c-right.b,right.a-right.c];
        for u in l {
            for v in r {
                if let Some(n)=Unit::try_new(u.cross(&v),Real::EPSILON*u.norm()*v.norm()){
                    test(n);test(-n);
                }
            }
        }
    }
    // A convex face already stores an outward normal and an incident
    // vertex. The other interval only needs the three triangle points.
    if let (Some(poly),Some(tri)) = (a.as_convex_polyhedron(), b.as_triangle()){
        for f in poly.faces() {
            let v=pos.inverse_transform_unit_vector(&-f.normal);
            let i=poly.vertices_adj_to_face()[f.first_vertex_or_edge as usize];
            let p=poly.points()[i as usize];
            let d=f.normal.dot(&(pos * tri.local_support_point_toward(&v) - p));
            if d>best {best=d;axis=Some((f.normal,v));}
        }
    }
    if let (Some(tri),Some(poly)) = (a.as_triangle(),b.as_convex_polyhedron()){
        for f in poly.faces(){
            let n=Unit::new_unchecked(pos.rotation * -*f.normal);
            let i=poly.vertices_adj_to_face()[f.first_vertex_or_edge as usize];
            let p=poly.points()[i as usize];
            let d=n.dot(&(pos * p - tri.local_support_point_toward(&n)));
            if d>best {best=d;axis=Some((n,f.normal));}
        }
    }
    let Some((mut n,mut v)) = axis else {return};
    if best > prediction + eps {
        hits.clear();
        return;
    }
    let plane=surface.is_some_and(|u|u.dot(&n)>crate::utils::COS_1_DEGREES);
    // Original points are retained only where they agree with the
    // separating plane. Edge-normal correction cannot extend a face.
    hits.points.retain(|p|p.dist >= best-eps);
    if !plane && !(ca,cb).project_local_normals(pos,n.as_mut_unchecked(),v.as_mut_unchecked()) {return;}
    let mut fa=PolygonalFeature::default();
    let mut fb=PolygonalFeature::default();
    pa.local_support_feature(&n,&mut fa);
    pb.local_support_feature(&v,&mut fb);
    let mut projected = ContactManifold::<M,D>::default();
    PolygonalFeature::contacts(pos,&pos.inverse(),&n,&v,&fa,&fb,&mut projected,false);
    projected.points.retain(|p| p.dist>=best-eps && p.dist<=prediction+eps);
    if projected.points.is_empty() && hits.points.is_empty() {
        // At an edge/vertex tangency clipping two flat features can be
        // empty. Translate the query parallel to the certified normal,
        // recover the closest witnesses, then map them back to the bodies.
        use crate::query::gjk::{GJKResult,VoronoiSimplex};
        let mut clear=*pos;
        clear.translation.vector+=*n*(eps*8.0-best);
        let query=query::details::contact_support_map_support_map_with_params(
            &clear,pa,pb,prediction+eps*16.0,&mut VoronoiSimplex::new(),Some(n));
        if let GJKResult::ClosestPoints(p1,p2,_) = query {
            let local2=clear.inverse_transform_point(&p2);
            let sep=pos*local2-p1;
            let d=sep.dot(&n);
            if d>=best-eps && d<=prediction+eps && (sep-*n*d).norm_squared()<=(prediction+eps).powi(2) {
                projected.points.push(query::TrackedContact::new(p1,local2,
                    crate::shape::PackedFeatureId::UNKNOWN,crate::shape::PackedFeatureId::UNKNOWN,d));
            }
        }
    }
    if !projected.points.is_empty() {
        if hits.local_n1.dot(&n) >= crate::utils::COS_1_DEGREES {projected.match_contacts(&hits.points);}
        hits.points=projected.points;
        hits.local_n1=*n;
        hits.local_n2=*v;
    }
}
