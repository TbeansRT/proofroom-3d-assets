import * as T from 'three'
import {KAR} from './catalog.mjs'
import {coltRoundRadius} from './dimensions.mjs'
import {grain} from './models.mjs'

// Silhouettes in the four existing game spaces. All pieces use the same
// +X axis, so removing the nose never moves or rotates the case.
export function cartridge(id,code){
 const double=['D074','D164','D181'].includes(code)
 const rifle=id===KAR,nine=id===0||double,rimmed=code==='B047'
 const radius=double?(code==='D181'?.127:.131):[.069,.082,.054,coltRoundRadius][id]
 const base=double?-radius*3.06:[-.2075,-.2125,-.3685,-.498][id]
 const live=new T.Group()
 const brass=new T.MeshStandardMaterial({vertexColors:true,metalness:.72,roughness:.5,roughnessMap:grain,emissive:0x160e05})
 const copper=brass.clone()
 copper.roughness=.46
 copper.emissive.setHex(0x180500)
 const gold=rifle?0xc19854:0xdba951,bright=0xfbcd7e,shadow=0x85552b
 // Divide at concave seams. Every solid is also a closed convex mesh
 // for detached props. Cap shading stays on those same triangles.
 function part(name,profile,material=brass,tint=gold){
  const shape=profile.map(([x,r])=>new T.Vector2(r*radius,base+x*radius))
  const segments=24
  const geometry=new T.LatheGeometry(shape,segments).rotateZ(-Math.PI/2)
  const uv=geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i),profile[i%profile.length][0]*.116)
  const colors=profile.flatMap(([,,color])=>new T.Color(color??tint).toArray())
  const surface=new T.Float32BufferAttribute(new Array(segments+1).fill(colors).flat(),3)
  geometry.setAttribute('color',surface)
  const mesh=new T.Mesh(geometry,material)
  mesh.name=name
  live.add(mesh)
 }
 const rim=rifle?.21:.26,end=rim+.26,rimSize=rimmed?1.085:1
 part('rim',[[0,0,0xad9470],[0,.34,0xe0ceab],[0,.39,0x513922],[0,.44,bright],
  [0,.92],[.045,rimSize,bright],[rim-.033,rimSize],[rim,.95,shadow],[rim,0,shadow]])
 part('groove',[[rim,0],[rim,.84,shadow],[end,.84,0xb4803c],[end,0]])
 const mouth=rimmed?9.31:rifle?9.64:nine?3.96:3.85
 const neck=rifle?.725:nine?.953:.99
 const lip=[[mouth-.045,neck],[mouth,neck-.02,bright],[mouth,neck-.12,bright],
  [mouth,neck-.16,0x3b2919],[mouth,0,0x0e0b08]]
 const body=[[end,0],[end,.855,shadow],[end+.185,1,bright]]
 if(rifle){
  part('body',[...body,[7.85,.93],[7.94,.914],[8.45,neck,bright],[8.45,0]])
  part('neck',[[8.45,0],[8.45,neck],...lip])
 }else part('body',[...body,...lip])
 const spent=live.clone()
 const nose=rifle
  ?[[0,.65],[.48,.65],[1.04,.63],[1.66,.585],[2.28,.491],[3.03,.339],[3.71,.158],[3.97,.066],[4.01,0]]
  :nine
  ?[[0,.891],[.29,.891],[.6,.859],[.96,.786],[1.29,.681],[1.57,.563],[1.784,.437],[1.918,.328],[2.005,.203],[2.047,.095],[2.055,0]]
  :[[0,.932],[.277,.913],[.552,.867],[.81,.777],[1.016,.658],[1.175,.494],[1.275,.303],[1.32,.144],[1.333,0]]
 part('jacket',[[mouth,0],...nose.map(([x,r])=>[mouth+x,r])],copper,nine?0xd28a4c:rifle?0xbf7540:0xc87449)
 return {live,spent,base,radius:radius*rimSize}
}
