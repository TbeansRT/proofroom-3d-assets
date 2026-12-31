import * as T from 'three'

// Track the same side-wall vertices across the material merge. All instances
// of an opening vertex, including those on the adjoining triangles, move
// together. No separate wall is made at the two ends of the opening.
export function portView(owner,wall,edge){
 const mat=wall.material
 const start=owner.children.slice(0,owner.children.indexOf(wall))
  .filter(m=>m.isMesh&&m.material===mat).reduce((n,m)=>n+m.geometry.attributes.position.count,0)
 const end=start+wall.geometry.attributes.position.count
 const bevel=wall.geometry.parameters.options.bevelSize
 const min=edge.at(-1)[0]-bevel,max=edge[0][0]+bevel
 // The lower recess shares the rim's X interval but none of its Y range.
 const bottom=Math.min(...edge.flatMap(p=>p.filter((_,i)=>i%2)))-bevel
 return ()=>{
  const shell=owner.children.find(m=>m.isMesh&&m.material===mat).geometry
  return (root,paint)=>mount(shell,owner,start,end,min,max,bottom,root,paint)
 }
}
function mount(shell,owner,start,end,min,max,bottom,root,paint){
 const p=shell.attributes.position,source=new Map(),corners=[],box=new T.Box3()
 for(let i=start;i<end;i++){
  if(p.getX(i)<min||p.getX(i)>max||p.getY(i)<bottom)continue
  const point=new T.Vector3().fromBufferAttribute(p,i)
  source.set(i,point);box.expandByPoint(point)
 }
 for(let i=start;i<end;i+=3)if(source.has(i)&&source.has(i+1)&&source.has(i+2))corners.push(i,i+1,i+2)
 const center=box.getCenter(new T.Vector3())
 const normal=shell.attributes.normal,rest=normal.array.slice(3*start,3*end)
 // Inspection highlights just the existing edge triangles. The closed
 // original wall remains their one mass and collision source, even hidden.
 const overlay=new T.BufferGeometry(),copy=new T.BufferAttribute(new Float32Array(corners.length*3),3)
 overlay.setAttribute('position',copy)
 paint.side=T.DoubleSide
 const view=new T.Mesh(overlay,paint)
 view.userData.nonSolid=true
 view.userData.bench=owner.userData.bench
 root.add(view)
 let last
 function update(item){
  const {size,depth,pos}=item
  root.position.copy(owner.position)
  if(last&&last[0]===size&&last[1]===depth&&pos.every((n,j)=>n===last[j+2]))return
  const home=size===1&&depth===1&&pos.every(n=>n===0)
  last=[size,depth,...pos]
  for(const [i,q] of source){
   p.setXYZ(i,center.x+(q.x-center.x)*size+pos[0],center.y+(q.y-center.y)*size+pos[1],center.z+(q.z-center.z)*depth+pos[2])
  }
  for(let j=0;j<corners.length;j++)copy.copyAt(j,p,corners[j])
  if(home)normal.array.set(rest,3*start)
  else{
   const triangle=new T.Triangle(),n=new T.Vector3()
   for(let i=start;i<end;i+=3){
    if(!source.has(i)&&!source.has(i+1)&&!source.has(i+2))continue
    triangle.setFromAttributeAndIndices(p,i,i+1,i+2).getNormal(n)
    for(let j=i;j<i+3;j++)normal.setXYZ(j,n.x,n.y,n.z)
   }
  }
  normal.needsUpdate=true
  overlay.computeVertexNormals()
  for(const geo of [shell,overlay]){
   geo.attributes.position.needsUpdate=true
   geo.computeBoundingBox();geo.computeBoundingSphere()
  }
 }
 return {view,update}
}
