const {chromium}=require('playwright')
;(async()=>{let b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
await Promise.all(["https://wmuzeach.pl/brepo/panel_repo/2023/11/28/czazeo/m-301-ml-002.jpg","https://cdn.rockislandauction.com/dev_cdn/79/547.jpg","https://wm.awm.gov.au/sites/default/files/images/2025-08/663-relawm40811001-1.jpg","https://photo.weaponsystems.net/image/s-carousel/n-fa_smg_grease_v1.jpg/--/img/ws/fa_smg_grease_v1.jpg"].map(async (u,i)=>{let p=await b.newPage({viewport:{width:820,height:360}})
try{await p.goto(u,{timeout:9000});await p.screenshot({path:'work/range/ref'+i+'.png'})}catch(e){console.log(i,e.message.slice(0,70))}}));await b.close()})()
