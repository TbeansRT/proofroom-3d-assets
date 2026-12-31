// Planar regions come directly from the new and retained axis-aligned
// contact faces. Rectangles are [left, right, near, far] in local X,Z.
function area(a,b,x,z,dx=0){
 const w=Math.min(a[1],b[1]+x+Math.min(0,dx))-Math.max(a[0],b[0]+x+Math.max(0,dx))
 const d=Math.min(a[3],b[3]+z)-Math.max(a[2],b[2]+z)
 return w>0&&d>0?w*d:0
}
export function bearingFaces(base,slide,carrier,patches,guide){
 const installed=()=>true
 const pair={base,slide,carrier,guide,
  entry:guide.entry,clearance:guide.clearance,lift:guide.lift,
  floor({x,y,z},dx=0,active=installed){
   const areas={}
   for(const side of patches){
    for(const [key,rect] of side.deck){
     if(!active(key))continue
     for(const face of side.foot){
      const size=area(rect,face,x,z,dx)
      if(size)areas[key]=(areas[key]??0)+size
     }
    }
   }
   this.floorAreas=areas
   this.floorOwners=Object.keys(areas)
   this.floorOwner=this.floorOwners[0]
   return this.floorOwner?guide.bottom-y:-Infinity
  },
  engaged({x,z},active=installed){
   return active(carrier)&&patches.some(p=>area(p.cap,p.lip,x,z)>0)
  },
  range(at,active=installed){
   return [-Infinity,this.engaged(at,active)?guide.rock[1]-at.y:Infinity]
  }
 }
 return pair
}
