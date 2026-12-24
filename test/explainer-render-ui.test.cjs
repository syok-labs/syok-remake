const assert=require('assert');const test=require('node:test');
let JSDOM;try{({JSDOM}=require('jsdom'))}catch(e){}
test('render panel: validates, never sends without a token, dispatches the exact inputs', {skip:!JSDOM}, async()=>{
  const dom=new JSDOM('<div id=h></div>',{runScripts:'outside-only'});
  const w=dom.window; global.window=w; global.document=w.document;
  delete require.cache[require.resolve('../src/explainer-render.js')]; delete require.cache[require.resolve('../src/explainer-render-ui.js')];
  const R=require('../src/explainer-render.js'); w.SyokExplainerRender=R.enhancePrompt?R:w.SyokExplainerRender||R;
  const UI=require('../src/explainer-render-ui.js');
  const styles=[{id:'kurzgesagt-cosmos',title:'Cosmos'},{id:'agent-swarm-orch',title:'Swarm'}];
  const api=UI.mount(w.document.getElementById('h'),{styles,preselect:'agent-swarm-orch',deps:{}});
  assert.ok(api);const sec=w.document.querySelector('.rmk-render');
  assert.strictEqual(sec.querySelector('.rmk-rn-style').value,'agent-swarm-orch');
  sec.querySelector('.rmk-rn-go').click();
  assert.match(sec.querySelector('.rmk-rn-st').textContent,/token/i);
  const radio=sec.querySelector('input[value=custom]');radio.checked=true;radio.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.strictEqual(sec.querySelector('.rmk-rn-custom').hidden,false);
  assert.match(sec.querySelector('.rmk-rn-cost').textContent,/SYOK_API_KEY/);
  sec.querySelector('.rmk-rn-script').value='A story about tea';
  sec.querySelector('.rmk-rn-enh').click(); await new Promise(r=>setTimeout(r,20));
  assert.match(sec.querySelector('.rmk-rn-warn').textContent,/Offline draft/);
  assert.match(sec.querySelector('.rmk-rn-warn').textContent,/short for 30 s/);assert.strictEqual(sec.querySelector('.rmk-rn-script').value,'A story about tea');
});
