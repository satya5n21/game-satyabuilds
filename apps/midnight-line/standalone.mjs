import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('./dist/',import.meta.url)))
const read=path=>readFileSync(path,'utf8')
let html=read('index.html').replace(/<link rel="preload"[^>]+>/,'')
html=html.replace(/<link rel="stylesheet"[^>]+href="([^"]+)">/,(_,path)=>'<style>'+read(path)+'</style>')
html=html.replace(/<script type="module"[^>]+src="([^"]+)"><\/script>/,(_,path)=>{
 let js=read(path)
 for(const map of ['day','night','detail']){
   const file='./'+map+'.webp'
   js=js.replaceAll(file,'data:image/webp;base64,'+readFileSync(file).toString('base64'))
 }
 return '<script type="module">'+js.replaceAll('</script','<\\/script')+'</script>'
})
writeFileSync('MIDNIGHT-LINE.html',html)
