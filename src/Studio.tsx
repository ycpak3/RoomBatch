/** 편집기를 바로 열고 저장 도면과 기본 템플릿을 보관소에서 다시 불러온다. */
import {useState} from 'react';
import {ArrowRight,Grid2X2} from 'lucide-react';
import Editor from './App';
import Footprint from './Footprint';
import {emptyProject,polygonArea,type Project} from './domain';
import {templates,fromTemplate} from './domain/templates';
import {savedSpaces} from './domain/library';

export default function Studio(){
 const [archive,setArchive]=useState(false);
 const [session,setSession]=useState(()=>({project:fromTemplate(templates[0]),prompt:'',note:'도면에서 가구를 움직이거나 배치 후보를 비교하세요.',saved:true}));
 const [library,setLibrary]=useState<ReturnType<typeof savedSpaces>>({spaces:[],skipped:0});
 const [alert,setAlert]=useState('');
 function open(project:Project,prompt:string,note:string,saved=false){setSession({project,prompt,note,saved});setArchive(false);}
 function navigate(view:'home'|'library',current?:Project,saved=false){
   if(view==='library'){if(current)setSession({project:current,prompt:current.prompt??'',note:'편집하던 도면을 열었습니다.',saved});try {setLibrary(savedSpaces());setAlert('');}catch{setAlert('저장한 도면을 불러올 수 없습니다.');}setArchive(true);}
   else open(emptyProject(),'','빈 도면을 열었습니다.');
 }
 if(!archive)return <Editor key={session.project.id} initial={session} onNavigate={navigate}/>;
  const cards = (
    <div className="room-cards">
      {templates.map((t) => (
        <button
          key={t.id}
          className="room-card"
          
          onClick={() =>
            open(
              fromTemplate(t),
              '' ,
              '템플릿 사본을 열었습니다. 수정 후 보관소에 저장할 수 있습니다.',
            )
          }
        >
          <div className={'room-art ' + t.id + '-art'}>
            <img src={'/' + t.id + '.webp'} alt="" />
          </div>
          <div className="card-info">
            <div>
              <strong>{t.name}</strong>
              <small>
                {t.size.join(' × ')}m · 가구 {t.items.length}개
              </small>
            </div>
            <ArrowRight size={18} />
          </div>
        </button>
      ))}
    </div>
  );
 return <div className="studio"><header className="studio-nav"><strong>RoomBatch</strong><button onClick={()=>setArchive(false)}>편집기로</button></header>        <div className="shelf-wrap archive">
          <h1>공간 보관소</h1>
          <p>저장한 배치를 이어서 편집하거나 템플릿에서 새 공간을 시작하세요.</p>
          <div className="shelf-heading">
            <h2>
              내 공간 <small>{library.spaces.length}</small>
            </h2>
          </div>
          {alert && (
            <p role="alert" className="notice">
              {alert}
            </p>
          )}
          {library.skipped > 0 && (
            <p className="notice">형식을 읽을 수 없는 저장본 {library.skipped}개가 있습니다.</p>
          )}
          {library.spaces.length ? (
            <div className="room-cards">
              {library.spaces.map(({ project, prompt, updated }) => (
                <button
                  key={project.id}
                  className="room-card"
                  onClick={() =>
                    open(project, prompt, '보관소에서 저장한 공간을 열었습니다.', true)
                  }
                >
                  <div className="room-art">
                    <Footprint p={project} />
                  </div>
                  <div className="card-info">
                    <div>
                      <strong>{project.name}</strong>
                      <small>
                        {polygonArea(project.room.points).toFixed(1)}㎡ ·{' '}
                        {updated
                          ? new Date(updated).toLocaleDateString('ko-KR')
                          : '이전 저장본'}
                      </small>
                    </div>
                    <ArrowRight size={18} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-shelf">
              <Grid2X2 size={28} />
              <strong>아직 저장한 공간이 없어요.</strong>
              <span>편집기에서 ‘저장’을 누르면 여기에 표시됩니다.</span>
              <button onClick={() => navigate('home')}>
                새 공간 만들기 <ArrowRight size={15} />
              </button>
            </div>
          )}
          <div className="shelf-heading">
            <h2>기본 템플릿</h2>
          </div>
          {cards}
        </div>
</div>;
}
