import {collection} from './catalog.mjs'
import models from './gallery-preview.json'
export function library($,current,choose,pause){
 const dialog=$('libraryDialog'),list=$('libraryList')
 $('libraryCount').textContent=collection.length+' 款'
 function populate(){
  for(const [index,m] of collection.entries()){
   const button=document.createElement('button'),image=document.createElement('img')
   const title=document.createElement('strong'),note=document.createElement('span'),count=document.createElement('small')
   button.dataset.sample=m.key;button.type='button'
   if(index>=4)button.id=m.key
   image.alt='';image.draggable=false
   const preview=models[m.code]
   if(preview){image.src=preview.src;count.textContent=preview.count+' 件'}
   title.textContent=m.name
   note.textContent=m.country.split('　')[0]+'　'+m.caliber
   button.append(image,title,note,count)
   button.onclick=()=>{dialog.close();choose(index)}
   list.append(button)
  }
 }
 $('library').onclick=()=>{
  pause()
  if(!list.childElementCount)populate()
  for(const [index,el] of [...list.children].entries())el.setAttribute('aria-pressed',index===current())
  dialog.showModal()
  list.children[current()].focus({preventScroll:true})
  list.children[current()].scrollIntoView({block:'nearest'})
 }
 $('libraryClose').onclick=()=>dialog.close()
 dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return
  const r=dialog.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
 })
}
