const path=require('node:path');
const fs=require('node:fs');
const esbuild=require('../../vite-core/node_modules/esbuild');
const root=path.resolve(__dirname,'../../vite-core');
const out=path.resolve(__dirname,'../target');
const {launch}=require('puppeteer-core');
(async()=>{
  const bundle=esbuild.buildSync({stdin:{resolveDir:root,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import {OverlayEditor} from './src/components/OverlayEditor';
    import {NewsTickerOverlay} from './src/components/NewsTickerOverlay';
    import {styles} from './src/components/SermonCard';
    const demo={name:'Pastor Daniel James',title:'Walking by Faith',reference:'2 Corinthians 5:7',focus:30,scale:100};
    const root=createRoot(document.getElementById('root'));
    window.renderCards=()=>root.render(<div style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:16,padding:16}}>
      {styles.map(([style,label])=><div key={style} className="relative mg-preview rounded-xl overflow-hidden" style={{height:290}}>
        <strong style={{position:"absolute",top:24,left:30,fontSize:20,color:"white"}}>{label}</strong>
        <NewsTickerOverlay ticker={{sermon:{...demo,style,align:style==='cinema'?'center':'left',scale:120}}}/>
      </div>)}</div>);
    root.render(<OverlayEditor open live={null} onClose={()=>{}} onLiveChange={()=>{}}/>);
  `},bundle:true,jsx:'automatic',loader:{'.css':'empty'},write:false,define:{'process.env.NODE_ENV':'"production"'}});
  const browser=await launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking']});
  try{
    const page=await browser.newPage();
    await page.setViewport({width:1240,height:740});
    fs.writeFileSync(path.join(out,'preview.html'),'<html></html>');
    await page.goto(require('url').pathToFileURL(path.join(out,'preview.html')).href);
    await page.setContent('<body style="background:#08111c"><div class="mg-studio" id="root"></div></body>');
    const index=fs.readFileSync(path.resolve(out,'../app/public/index.html'),'utf8');
    const css=index.match(/href="\.\/(assets\/index-[^"]+\.css)"/)[1];
    await page.addStyleTag({path:path.resolve(out,'../app/public',css)});
    const dir=path.resolve(out,'../app/public/assets');
    const lazy=fs.readdirSync(dir).filter(f=>f.endsWith('.css')&&fs.readFileSync(path.join(dir,f),'utf8').includes('.sermon-layer')).sort((a,b)=>fs.statSync(path.join(dir,b)).mtimeMs-fs.statSync(path.join(dir,a)).mtimeMs)[0];
    await page.addStyleTag({path:path.join(dir,lazy)});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.waitForSelector('.mg-preview .sermon-card');
    await page.screenshot({path:path.join(out,'editor.png')});
    await page.evaluate(()=>document.querySelector('.mg-studio fieldset').scrollIntoView({block:'start'}));
    await page.screenshot({path:path.resolve(out,'../Overlay-controls.png')});
    await page.setViewport({width:1320,height:628});
    await page.evaluate(()=>window.renderCards());
    await page.waitForSelector('.sermon-cinema');
    await page.screenshot({path:path.resolve(out,'../Sermon-designs.png')});
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

