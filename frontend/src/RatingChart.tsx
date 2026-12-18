import { useId, useState } from 'react'
import type { Stats } from './types'
import { date } from './api'
export function RatingChart({history}:{history:Stats['rating_history']}) {
  const [time,setTime]=useState('blitz')
  const gradient=useId().replace(/:/g,'')
  const available=[...new Set(history.map(p=>p.time_class))]
  const active=available.includes(time)?time:available[0]||time
  const points=history.filter(p=>p.time_class===active)
  const ratings=points.map(p=>p.rating),low=Math.min(...ratings)-30,high=Math.max(...ratings)+30
  const coords=points.map((p,i)=>`${40+(i/Math.max(points.length-1,1))*630},${145-((p.rating-low)/(high-low))*120}`)
  return <section className="panel rating-panel"><div className="section-heading"><div><h2>Hành trình Elo</h2><p>Rating theo từng ngày và thể loại</p></div><select aria-label="Thể loại biểu đồ rating" value={active} onChange={e=>setTime(e.target.value)}>{(available.length?available:['blitz','rapid','bullet']).map(t=><option key={t}>{t}</option>)}</select></div>
    {points.length?<><div className="rating-current">{points.at(-1)?.rating}<span>Elo · {active}</span></div><svg viewBox="0 0 700 190" role="img" aria-label={`Biểu đồ rating ${active}, ${points.length} ngày`}><defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#86d3ac" stopOpacity=".25"/><stop offset="100%" stopColor="#86d3ac" stopOpacity="0"/></linearGradient></defs>{[25,85,145].map((y,i)=><g key={y}><line x1="40" y1={y} x2="670" y2={y} stroke="#ffffff0b"/><text x="0" y={y+4} fill="#9099ab" fontSize="12">{Math.round(high-(high-low)*i/2)}</text></g>)}<polygon points={`40,160 ${coords.join(' ')} ${coords.at(-1)?.split(',')[0]},160`} fill={`url(#${gradient})`}/><polyline points={coords.join(' ')} fill="none" stroke="#86d3ac" strokeWidth="2.5" strokeLinejoin="round"/>{points.length===1&&<circle cx="40" cy={coords[0].split(',')[1]} r="4" fill="#86d3ac"/>}<text x="40" y="183" fill="#9099ab" fontSize="12">{date(points[0].end_time)}</text><text x="670" y="183" textAnchor="end" fill="#9099ab" fontSize="12">{date(points.at(-1)!.end_time)}</text></svg></>:<div className="chart-empty"><div className="chart-grid"/><p>Đồng bộ ván đấu để bắt đầu theo dõi rating.</p></div>}
  </section>
}
