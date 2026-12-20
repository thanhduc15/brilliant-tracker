import {ChevronLeft,ChevronRight} from 'lucide-react'
import {publishedNotation,type PublishedNavigation} from './published'

type Props={navigation:PublishedNavigation;disabled:boolean;error:string;onStep:(direction:-1|1)=>void}
export default function PublishedMoveNavigator({navigation,disabled,error,onStep}:Props){
  return <nav className="published-move-navigation" aria-label="Chuyển Brilliant/Great" data-current-move={navigation.currentId}>
    <div className="published-move-navigation-buttons">
      <button className="secondary" aria-label="Brilliant/Great trước" disabled={disabled||!navigation.previous} title={navigation.previous?`${navigation.previous.label==='brilliant'?'Brilliant':'Great'} ${publishedNotation(navigation.previous)}`:'Đầu danh sách'} onClick={()=>onStep(-1)}><ChevronLeft size={19}/><span>Brilliant/Great trước</span></button>
      <button className="secondary" aria-label="Brilliant/Great tiếp theo" disabled={disabled||!navigation.next} title={navigation.next?`${navigation.next.label==='brilliant'?'Brilliant':'Great'} ${publishedNotation(navigation.next)}`:'Cuối danh sách'} onClick={()=>onStep(1)}><span>Brilliant/Great tiếp theo</span><ChevronRight size={19}/></button>
    </div>
    <p aria-live="polite">Kết quả {navigation.position.toLocaleString('vi-VN')} / {navigation.total.toLocaleString('vi-VN')} · {navigation.filtered?'Theo bộ lọc và thứ tự đang chọn':'Toàn bộ Brilliant/Great'}</p>
    {error&&<p className="error-text" role="alert">{error}</p>}
  </nav>
}
