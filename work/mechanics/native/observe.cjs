// Changes to Apache-2.0 Rapier 0.26.1 and its JS binding. This observer uses
// solved impulses at each substep, never a post-step guess at the contact force.
// The unsolved and final velocity arrays have angular components sqrt(I) w.
// The existing Jacobians project them directly into contact velocity.
const fs=require('node:fs'),path=require('node:path')
const out=path.resolve(__dirname,'../../mech-native')
const lib=path.join(out,'rapier3d-0.26.1/src')
const solver='dynamics/solver/',cc=solver+'contact_constraint/'
let marker='// Workshop work meter'
function inject(file,changes){
  const p=path.resolve(lib,file)
  let s=fs.readFileSync(p,'utf8').replaceAll('\r','')
  if(s.includes(marker+'. Modified'))return
  for(const [match,repl] of changes){
    if(s.split(match).length!==2)throw Error('ambiguous source '+file+' '+match)
    s=s.replace(match,repl)
  }
  fs.writeFileSync(p,marker+'. Modified from the Apache-2.0 upstream source.\n'+s)
}
inject(solver+'velocity_solver.rs',[
 ['        for substep_id in 0..num_substeps {',`        let mut initial = Vec::new();
        for substep_id in 0..num_substeps {
            initial.clone_from(&self.solver_vels);`],
 ['        }\n    }\n\n    #[profiling::function]\n    pub fn integrate_positions',`            let (_, rows) = contact_constraints.iter_constraints_mut();
            for c in rows {
                use crate::dynamics::solver::AnyConstraintMut;
                match c {
                    AnyConstraintMut::OneBody(t) => t.measure(&initial, &self.solver_vels),
                    AnyConstraintMut::TwoBodies(t) => t.measure(&initial, &self.solver_vels),
                    _ => {}
                }
            }
        }
    }

    #[profiling::function]
    pub fn integrate_positions`]
])
for(const name of ['one','two']){
 const two=name==='two'
 const m=`
    // Sum signed work as J times the mean contact-point velocity. Use the
    // actual velocity at each solver substep, including off-centre rotation.
    fn measure(&mut self, before: &[SolverVel<Real>], after: &[SolverVel<Real>]) {
        let i=self.solver_vel2;
        let w2=(before[i].angular+after[i].angular)*0.5;
        let v2=(before[i].linear+after[i].linear)*0.5;
        ${two?`let j=self.solver_vel1;
        let w1=(before[j].angular+after[j].angular)*0.5;
        let rel=(before[j].linear+after[j].linear)*0.5-v2;`:'let rel = -v2;'}
        let t=[self.tangent1,self.dir1.cross(&self.tangent1)];
        for k in 0..self.num_contacts as usize {
            let e=&self.elements[k];
            let n=&e.normal_part;
            let f=&e.tangent_part;
            let mut friction=0.0;
            for d in 0..2 {
                let u=rel.dot(&t[d])+w2.dot(&f.gcross2[d])${two?'+w1.dot(&f.gcross1[d])':''};
                friction+=f.impulse[d]*u;
            }
            let normal=rel.dot(&self.dir1)+w2.dot(&n.gcross2)${two?'+w1.dot(&n.gcross1)':''};
            self.measured[k][0]+=n.impulse;
            self.measured[k][1]-=n.impulse*normal;
            self.measured[k][2]-=friction;
            self.measured[k][3]+=f.impulse.norm();
        }
    }`
 inject(cc+name+'_body_constraint.rs',[
  ['    pub manifold_id: ContactManifoldIndex,','    pub measured: [[Real; 4]; MAX_MANIFOLD_POINTS],\n    pub manifold_id: ContactManifoldIndex,'],
  ['            manifold_id: ContactManifoldIndex::MAX,','            measured: [[0.0; 4]; MAX_MANIFOLD_POINTS],\n            manifold_id: ContactManifoldIndex::MAX,'],
  ['            constraint.manifold_id = manifold_id;','            constraint.measured = [[0.0; 4]; MAX_MANIFOLD_POINTS];\n            constraint.manifold_id = manifold_id;'],
  ['    pub fn writeback_impulses(&self,',m.replace('    fn measure','    pub(crate) fn measure')+'\n    pub fn writeback_impulses(&self,'],
  ['            let active_contact = &mut manifold.points[contact_id as usize];','            let active_contact = &mut manifold.points[contact_id as usize];\n            active_contact.data.measured = self.measured[k];']
 ])
}
inject('geometry/contact_pair.rs',[
 ['pub struct ContactData {','pub struct ContactData {\n    /// Normal impulse, signed normal/tangent losses, absolute tangent impulse.\n    #[cfg_attr(feature = "serde-serialize", serde(skip))]\n    pub measured: [Real; 4],'],
 ['impl Default for ContactData {\n    fn default() -> Self {\n        Self {','impl Default for ContactData {\n    fn default() -> Self {\n        Self {\n            measured: [0.0;4],']
])
inject('geometry/mod.rs',[
 ['pub struct ContactForceEvent {','pub struct ContactForceEvent {\n    /// Read-only work and application point of the largest solved impulse.\n    pub measured: [Real; 8],'],
 ['            let mut total_manifold_impulse = 0.0;',`            for p in &m.data.solver_contacts {
                let x=m.points[p.contact_id as usize].data.measured;
                for i in 0..4 {result.measured[i]+=x[i];}
                if x[0]>largest {
                    largest=x[0];
                    for i in 0..3 {result.measured[i+4]=p.point[i];}
                    result.measured[7]=p.dist;
                }
            }
            let mut total_manifold_impulse = 0.0;`],
 ['        for m in &pair.manifolds {','        let mut largest=0.0;\n        for m in &pair.manifolds {']
])
inject('../../rapierjs/src/pipeline/event_queue.rs',[
 ['impl RawContactForceEvent {','impl RawContactForceEvent {\n    pub fn work_meter(&self, i: usize) -> f32 { self.0.measured[i] }']
])

marker='// Workshop joint meter'
inject('dynamics/joint/impulse_joint/impulse_joint.rs',[
 ['pub struct ImpulseJoint {',`pub struct ImpulseJoint {
    /// Signed reduction in mechanical energy and net linear impulse.
    #[cfg_attr(feature = "serde-serialize", serde(skip))]
    pub measured: [Real; 4],`]
])
inject('dynamics/joint/impulse_joint/impulse_joint_set.rs',[
 ['let joint = ImpulseJoint {','let joint = ImpulseJoint {\n            measured: [0.0;4],']
])
inject('pipeline/physics_pipeline.rs',[
 ['        let mut modified_colliders = colliders.take_modified();',`        for e in impulse_joints.joints_mut() {
            e.weight.measured=[0.0;4];
        }
        let mut modified_colliders = colliders.take_modified();`]
])
inject(solver+'island_solver.rs',[
 ['self.velocity_solver.solve_constraints(\n            &params,','self.velocity_solver.solve_constraints(\n            impulse_joints,\n            &params,']
])
inject(solver+'velocity_solver.rs',[
 ['    pub fn solve_constraints(\n        &mut self,','    pub fn solve_constraints(\n        &mut self,\n        joints: &mut [JointGraphEdge],'],
 ['            let (_, rows) = contact_constraints.iter_constraints_mut();',`            // Joint impulse sign convention: +lambda on body 1,
            // -lambda on body 2. Linear and angular terms share a row.
            let (_, joint_rows) = joint_constraints.iter_constraints_mut();
            let mean = |i: usize| {
                let a=&initial[i]; let b=&self.solver_vels[i];
                ((a.linear+b.linear)*0.5, (a.angular+b.angular)*0.5)
            };
            for row in joint_rows {
                use crate::dynamics::solver::AnyConstraintMut;
                let (idx,j,loss)=match row {
                    AnyConstraintMut::OneBody(t) => {
                        let (v2,w2)=mean(t.solver_vel2[0]);
                        let f=t.lin_jac*t.impulse;
                        (t.joint_id[0], f, v2.dot(&f)+w2.dot(&t.ang_jac2)*t.impulse)
                    }
                    AnyConstraintMut::TwoBodies(t) => {
                        let (v1,w1)=mean(t.solver_vel1[0]);
                        let (v2,w2)=mean(t.solver_vel2[0]);
                        let f=t.lin_jac*t.impulse;
                        (t.joint_id[0], f, (v2-v1).dot(&f)
                            +(w2.dot(&t.ang_jac2)-w1.dot(&t.ang_jac1))*t.impulse)
                    }
                    _ => continue
                };
                let out=&mut joints[idx].weight.measured;
                out[0]+=loss;
                for i in 0..3 {out[i+1]+=j[i];}
            }
            let (_, rows) = contact_constraints.iter_constraints_mut();`]
])
inject('../../rapierjs/src/dynamics/impulse_joint.rs',[
 ['    /// The type of this joint.\n    pub fn jointType',`    pub fn work_meter(&self, handle: FlatHandle, index: usize) -> f32 {
        self.map(handle, |j| j.measured[index])
    }

    /// The type of this joint.
    pub fn jointType`]
])

// Keep the heavy contact scan on the wasm side. It is purely observational.
const reader=path.join(out,'rapierjs/src/geometry/narrow_phase.rs')
if(!fs.readFileSync(reader,'utf8').includes('fn surface_contacts(')){
  fs.appendFileSync(reader,'\n'+fs.readFileSync(path.join(__dirname,'contact-read.rs'),'utf8'))
}

// Export the solver's existing time-independent joint regularization scale.
// This binding changes no degrees of freedom or joint definitions.
marker='// Workshop joint solver setting'
inject(path.join(out,'rapierjs/src/dynamics/integration_parameters.rs'),[
 ['    #[wasm_bindgen(setter)]\n    pub fn set_contact_natural_frequency',`    #[wasm_bindgen(getter)]
    pub fn joint_natural_frequency(&self) -> f32 {
        self.0.joint_natural_frequency
    }

    #[wasm_bindgen(setter)]
    pub fn set_joint_natural_frequency(&mut self, value: f32) {
        self.0.joint_natural_frequency = value
    }

    #[wasm_bindgen(setter)]
    pub fn set_contact_natural_frequency`],
])

marker='// Workshop joint damping setting'
inject(path.join(out,'rapierjs/src/dynamics/integration_parameters.rs'),[
 ['    #[wasm_bindgen(setter)]\n    pub fn set_contact_natural_frequency',`    #[wasm_bindgen(getter)]
    pub fn joint_damping_ratio(&self) -> f32 {
        self.0.joint_damping_ratio
    }

    #[wasm_bindgen(setter)]
    pub fn set_joint_damping_ratio(&mut self, value: f32) {
        self.0.joint_damping_ratio = value
    }

    #[wasm_bindgen(setter)]
    pub fn set_contact_natural_frequency`],
])

marker='// Workshop contact witnesses'
inject('geometry/mod.rs',[
 ['#[derive(Copy, Clone, PartialEq, Debug, Default)]\n/// Event occurring when the sum', '#[derive(Clone, PartialEq, Debug, Default)]\n/// Event occurring when the sum'],
 ['    pub measured: [Real; 8],',`    pub measured: [Real; 8],
    /// Solver point, normal directed from collider one, spacing and impulse.
    pub loaded_points: Vec<Real>,`],
 ['                if x[0]>largest {',`                if x[0]>0.0 {
                    result.loaded_points.extend_from_slice(p.point.coords.as_slice());
                    result.loaded_points.extend_from_slice(m.data.normal.as_slice());
                    result.loaded_points.extend_from_slice(&[p.dist,x[0]]);
                }
                if x[0]>largest {`]
])
inject('../../rapierjs/src/pipeline/event_queue.rs',[
 ['impl RawContactForceEvent {',`impl RawContactForceEvent {
    pub fn loaded_points(&self) -> Vec<f32> { self.0.loaded_points.clone() }`]
])

// Refresh the speculative sweep before collision detection. Upstream updates
// effective forces only after the first detection pass, so a new load from
// rest could be missing from both the broad-phase bounds and the solver rows.
marker='// Workshop load prediction'
inject('pipeline/physics_pipeline.rs',[
 ['        // Disabled colliders are treated as if they were removed.',`        for handle in modified_bodies.iter() {
            let Some(rb) = bodies.get_mut_internal(*handle) else { continue; };
            if !rb.is_dynamic() || rb.soft_ccd_prediction() <= 0.0 { continue; }
            let mass = rb.mprops.effective_mass();
            rb.forces.compute_effective_force_and_torque(gravity, &mass);
            // Mark a changed *bound* for broad/narrow phase. The transform
            // itself is never altered. Motion still uses the normal solver.
            for &key in rb.colliders() {
                if let Some(co) = colliders.get_mut_internal(key) {
                    co.changes |= ColliderChanges::POSITION;
                    modified_colliders.push_once(key, co);
                }
            }
        }

        // Disabled colliders are treated as if they were removed.`]
])

// Retain both real local witnesses. A manifold midpoint projected back onto
// its normal is not the original point at a seam or a reused contact.
marker='// Workshop face meter'
inject('geometry/contact_pair.rs',[
 ['pub measured: [Real; 4],','pub measured: [Real; 5],'],
 ['measured: [0.0;4],','measured: [0.0;5],']
])
for(const name of ['one','two']){
  const two=name==='two'
  const pointSpeed=two?
    '((before[j].linear+inc[j].linear)-v2_start).dot(&self.dir1)+(before[j].angular+inc[j].angular).dot(&n.gcross1)':
    '-v2_start.dot(&self.dir1)'
  inject(cc+name+'_body_constraint.rs',[
    ['pub measured: [[Real; 4]; MAX_MANIFOLD_POINTS]','pub measured: [[Real; 5]; MAX_MANIFOLD_POINTS]'],
    ['measured: [[0.0; 4]; MAX_MANIFOLD_POINTS]','measured: [[0.0; 5]; MAX_MANIFOLD_POINTS]'],
    ['constraint.measured = [[0.0; 4]; MAX_MANIFOLD_POINTS];','constraint.measured = [[0.0; 5]; MAX_MANIFOLD_POINTS];'],
    ['fn measure(&mut self, before: &[SolverVel<Real>], after: &[SolverVel<Real>])','fn measure(&mut self, before: &[SolverVel<Real>], after: &[SolverVel<Real>], inc: &[SolverVel<Real>])'],
    ['self.measured[k][3]+=f.impulse.norm();',`self.measured[k][3]+=f.impulse.norm();
            // Approach immediately before a loaded substep. Include that
            // substep's force increment but never its response impulse.
            if n.impulse > 0.0 {
                let v2_start=before[i].linear+inc[i].linear;
                let sep=${pointSpeed}
                    +(before[i].angular+inc[i].angular).dot(&n.gcross2);
                self.measured[k][4]=self.measured[k][4].max(-sep);
            }`]
  ])
}
inject(solver+'velocity_solver.rs',['OneBody','TwoBodies'].map(k=>[
  k+'(t) => t.measure(&initial, &self.solver_vels)',
  k+'(t) => t.measure(&initial, &self.solver_vels, &self.solver_vels_increment)'
]))
inject('geometry/mod.rs',[
 ['result.loaded_points.extend_from_slice(&[p.dist,x[0]]);',`result.loaded_points.extend_from_slice(&[p.dist,x[0]]);
                    let point=&m.points[p.contact_id as usize];
                    let l=m.subshape_pos1.map_or(point.local_p1,|s|s*point.local_p1);
                    let r=m.subshape_pos2.map_or(point.local_p2,|s|s*point.local_p2);
                    result.loaded_points.extend_from_slice(l.coords.as_slice());
                    result.loaded_points.extend_from_slice(r.coords.as_slice());
                    result.loaded_points.push(x[4]);`]
])
inject('../../rapierjs/src/pipeline/event_queue.rs',[
 ['pub fn loaded_points(&self) -> Vec<f32> { self.0.loaded_points.clone() }',`pub fn loaded_points(&self) -> Vec<f32> {
        self.0.loaded_points.chunks_exact(15).flat_map(|p|p[..8].iter().copied()).collect()
    }
    pub fn face_meter(&self) -> Vec<f32> { self.0.loaded_points.clone() }`]
])

// Read the angular impulse of a force-based torsion spring separately
// from the five rigid bearing rows. Reset with the other per-step readings.
marker='// Workshop torsion sensor'
inject('dynamics/joint/impulse_joint/impulse_joint.rs',[
 ['pub measured: [Real; 4],','pub measured: [Real; 5],']
])
inject('dynamics/joint/impulse_joint/impulse_joint_set.rs',[
 ['measured: [0.0;4],','measured: [0.0;5],']
])
inject('pipeline/physics_pipeline.rs',[
 ['e.weight.measured=[0.0;4];','e.weight.measured=[0.0;5];']
])
inject(solver+'velocity_solver.rs',[
 ['let (idx,j,loss)=match row {',`let (idx,j,loss,kind,impulse)=match row {`],
 ['f, v2.dot(&f)+w2.dot(&t.ang_jac2)*t.impulse)','f, v2.dot(&f)+w2.dot(&t.ang_jac2)*t.impulse, t.writeback_id, t.impulse)'],
 ['-w1.dot(&t.ang_jac1))*t.impulse)','-w1.dot(&t.ang_jac1))*t.impulse, t.writeback_id, t.impulse)'],
 ['out[0]+=loss;',`out[0]+=loss;
                if matches!(kind, crate::dynamics::solver::WritebackId::Motor(i) if i>=3) {
                    out[4]-=impulse;
                }`]
])

// Distinct member frames of a joint inside two compound bodies.
marker='// Workshop joint member frames'
inject('../../rapierjs/src/dynamics/impulse_joint.rs',[
 ['    /// The position of the first anchor of this joint.',`    // Compose once after construction. Leave both local anchors and the mask intact.
    pub fn joint_member_frames(&mut self, handle: FlatHandle, a: &RawRotation, b: &RawRotation) {
        self.map_mut(handle, |j| {
            j.data.local_frame1.rotation = a.0 * j.data.local_frame1.rotation;
            j.data.local_frame2.rotation = b.0 * j.data.local_frame2.rotation;
        });
    }

    /// The position of the first anchor of this joint.`]
])
