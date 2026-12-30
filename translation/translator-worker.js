// SPDX-License-Identifier: MPL-2.0
// Local worker adapter for the Mozilla Bergamot runtime. Plain text only.
importScripts("bergamot-translator-worker.js");
let lib,model,service;
const config = [
  'beam-size: 1', 'normalize: 1.0', 'word-penalty: 0', 'max-length-break: 128',
  'mini-batch-words: 1024', 'workspace: 128', 'max-length-factor: 2.0',
  'skip-cost: true', 'cpu-threads: 0', 'quiet: true', 'quiet-translation: true',
  'gemm-precision: int8shiftAlphaAll', 'alignment: soft'
].join("\n");
function memory(bytes,alignment){
  const chunk=new lib.AlignedMemory(bytes.byteLength,alignment);
  chunk.getByteArrayView().set(new Uint8Array(bytes));
  return chunk;
}
async function init(){
  const res=await fetch("bergamot-translator-worker.wasm",{credentials:"omit",referrerPolicy:"no-referrer"});
  if(!res.ok)throw Error("翻訳エンジンを読み込めませんでした");
  const wasmBinary=await res.arrayBuffer();
  await new Promise((resolve,reject)=>{
    lib=loadBergamot({wasmBinary, INITIAL_MEMORY:41943040, print:()=>{}, onAbort:()=>reject(Error("翻訳エンジンを起動できませんでした")),onRuntimeInitialized:resolve});
  });
}
function load(pair,data){
  const vocab=new lib.AlignedMemoryList();
  data.vocabs.forEach(v=>vocab.push_back(memory(v,64)));
  model=new lib.TranslationModel(pair.from,pair.to,config,memory(data.model,256),memory(data.shortlist,64),vocab,null);
  service=new lib.BlockingService({cacheSize:0});
}
function translate({texts}){
  const input=new lib.VectorString(), options=new lib.VectorResponseOptions();
  let out;
  try{
    for(const {text} of texts){
      input.push_back(text);
      options.push_back({qualityScores:false,alignment:true,html:false});
    }
    out=service.translate(model,input,options);
    return texts.map((_,i)=>{const line=out.get(i);try{return {target:{text:line.getTranslatedText()}}}finally{line.delete()}});
  }finally{out?.delete();input.delete();options.delete()}
}
self.onmessage=async ({data:{id,name,args}})=>{
  try{
    let result;
    if(name==='initialize')await init();
    else if(name==='loadTranslationModel')load(...args);
    else if(name==='translate')result=translate(...args);
    else throw Error("Unexpected message");
    self.postMessage({id,result});
  }catch(err){self.postMessage({id,error:String(err)})}
};
