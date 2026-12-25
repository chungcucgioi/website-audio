import {requestJSON} from './request-json';
import {validPosition,type ReaderPosition} from './reader-position';

type Place = {page:number,bookmark:ReaderPosition|null};
type Draft = {revision:number, place:Place, sending:Place|null};
const pending = new Map<string,Promise<void>>();
const same = (a:Place|null,b:Place|null) => JSON.stringify(a)===JSON.stringify(b);

export class ReaderProgress {
  private readonly key:string;
  private readonly url:string;
  private revision=0;
  private saved:Place|null=null;
  private latest:Place|null=null;
  private sending:Place|null=null;
  private running=false;
  ready=false;
  constructor(userId:string,chapterId:string,private report:(msg:string)=>void){
    this.key='nghe-reader-v1:'+userId+':'+chapterId;
    this.url='/api/admin/chapters/'+encodeURIComponent(chapterId)+'/progress';
  }
  async open():Promise<Place> {
    await pending.get(this.key);
    const {progress}=await requestJSON(this.url);
    this.revision=progress?.revision||0;
    this.saved=progress?{page:progress.page,bookmark:progress.bookmark||null}:null;
    this.latest=this.saved; this.ready=true;
    try {
      const draft:Draft=JSON.parse(sessionStorage.getItem(this.key)||'null');
      if(draft && Number.isSafeInteger(draft.place.page) && draft.place.page>=0 && validPosition(draft.place.bookmark)
        && (draft.revision===this.revision || (draft.revision+1===this.revision && same(draft.sending,this.saved)))) {
        this.latest=draft.place;
      }
    } catch {}
    return this.latest||{page:0,bookmark:null};
  }
  save(place:Place) {
    if(!this.ready)return;
    this.latest=place;
    if(this.running){this.remember();return}
    if(same(this.saved,place))return;
    this.running=true;
    const task=this.drain();
    pending.set(this.key,task);
    void task.finally(()=>{if(pending.get(this.key)===task)pending.delete(this.key)});
  }
  private remember(){
    try{sessionStorage.setItem(this.key,JSON.stringify({revision:this.revision,place:this.latest,sending:this.sending}))}catch{}
  }
  private async drain(){
    try {
      while(this.latest && !same(this.saved,this.latest)){
        this.sending=this.latest;this.remember();
        const r=await requestJSON(this.url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...this.sending,revision:this.revision}),keepalive:true});
        this.revision=r.revision;this.saved=this.sending;
      }
      try{sessionStorage.removeItem(this.key)}catch{}
      this.report('');
    } catch(err:any) {
      if(err.status===409){this.ready=false;try{sessionStorage.removeItem(this.key)}catch{}}
      this.report(err.status===409?err.message:'Chưa lưu được vị trí đọc. Kiểm tra kết nối rồi thử lại.');
    } finally {this.running=false;this.sending=null}
  }
}
