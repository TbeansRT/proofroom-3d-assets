import {stage} from './stage.mjs'
document.body.style='margin:0;background:radial-gradient(ellipse at 45% 30%,#e4e1d6,#b0afa5);'
const canvas=document.body.appendChild(document.createElement('canvas'))
canvas.style='display:block;width:100vw;height:100vh'
stage(canvas).then(s=>{window.s=s;s.render()})
