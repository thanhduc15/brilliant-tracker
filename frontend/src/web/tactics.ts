import {Chess,type Square} from 'chess.js'
import type {BoardArrow} from '../Board'
import type {WebAnalysis} from './chess'
import {evaluationText,type PreparedVariation} from './explain'

const names:Record<string,string>={p:'tốt',n:'mã',b:'tượng',r:'xe',q:'hậu',k:'vua'}
export type TacticalFact={id:string;title:string;text:string;arrows:BoardArrow[]}
export type TacticalIdea=TacticalFact&{line:PreparedVariation;index:number;context:string}
const arrow=(from:string,to:string,label:string):BoardArrow=>({from,to,kind:'tactic',label})

/** Describes observable geometry. An attack alone never implies winning material. */
export function positionMotifs(fen:string,uci:string):TacticalFact[]{
  try{
    const before=new Chess(fen),after=new Chess(fen),move=after.move(uci),own=move.color,enemy=own==='w'?'b':'w'
    const enemyPieces=after.board().flat().filter(piece=>piece?.color===enemy),facts:TacticalFact[]=[]
    const king=enemyPieces.find(piece=>piece?.type==='k')!
    if(after.isCheckmate())facts.push({id:'mate',title:'Chiếu hết',text:`${names[move.piece]} đến ${move.to}, khiến vua đối phương bị chiếu và không còn nước hợp lệ để thoát.`,arrows:[]})
    if(move.promotion)facts.push({id:'promotion',title:'Phong cấp',text:`Tốt đến ${move.to} và phong thành ${names[move.promotion]}.`,arrows:[]})
    const targets=enemyPieces.filter(piece=>piece&&piece.type!=='p'&&after.attackers(piece.square,own).includes(move.to))
    if(targets.length>=2)facts.push({id:'fork',title:'Tấn công kép',text:`${names[move.promotion||move.piece]} ở ${move.to} đồng thời tấn công ${targets.map(piece=>`${names[piece!.type]} ở ${piece!.square}`).join(' và ')}. Một lần di chuyển tạo nhiều mục tiêu; việc có thắng quân hay không còn tùy cách đối thủ đáp trả.`,arrows:targets.map(piece=>arrow(move.to,piece!.square,'Mục tiêu của đòn tấn công kép'))})
    if(king&&'brq'.includes(move.promotion||move.piece)){
      const dx=king.square.charCodeAt(0)-move.to.charCodeAt(0),dy=Number(king.square[1])-Number(move.to[1]),type=move.promotion||move.piece
      if((dx===0||dy===0||Math.abs(dx)===Math.abs(dy))&&(type==='q'||(type==='r'&&(dx===0||dy===0))||(type==='b'&&Math.abs(dx)===Math.abs(dy)))){
        const between=[];let x=move.to.charCodeAt(0)+Math.sign(dx),y=Number(move.to[1])+Math.sign(dy)
        while(x!==king.square.charCodeAt(0)||y!==Number(king.square[1])){const square=(String.fromCharCode(x)+y) as Square,piece=after.get(square);if(piece)between.push({...piece,square});x+=Math.sign(dx);y+=Math.sign(dy)}
        if(between.length===1&&between[0].color===enemy){const pinned=between[0];facts.push({id:'pin',title:'Ghim vào vua',text:`${names[type]} ở ${move.to} tạo một đường thẳng qua ${names[pinned.type]} ở ${pinned.square} tới vua ở ${king.square}. Quân bị ghim không thể rời đường này nếu làm lộ vua.`,arrows:[arrow(move.to,king.square,'Đường ghim vào vua')]})}
      }
    }
    for(const target of enemyPieces.filter(piece=>piece&&'kqr'.includes(piece.type))){
      const original=before.get(target!.square);if(original?.color!==enemy||original.type!==target!.type)continue
      for(const source of after.attackers(target!.square,own)){
        const piece=after.get(source),old=before.get(source)
        if(source===move.to||!piece||!old||old.type!==piece.type||old.color!==own||!'brq'.includes(piece.type)||before.attackers(target!.square,own).includes(source))continue
        facts.push({id:'discovered',title:target!.type==='k'?'Chiếu mở':'Mở đường tấn công',text:`Việc rời ${move.from} mở đường cho ${names[piece.type]} ở ${source} tấn công ${names[target!.type]} ở ${target!.square}. ${target!.type==='k'?'Đối thủ phải xử lý nước chiếu này.':'Đây là mục tiêu mới xuất hiện trên đường đi của quân.'}`,arrows:[arrow(source,target!.square,'Đường tấn công vừa được mở')]})
      }
    }
    if(move.captured)facts.push({id:'capture',title:'Bắt quân',text:`${names[move.piece]} từ ${move.from} đến ${move.to} để bắt ${names[move.captured]}${move.isEnPassant()?' bằng luật bắt tốt qua đường':''}.`,arrows:[]})
    if(after.isCheck()&&!after.isCheckmate()&&!facts.some(fact=>fact.id==='discovered'))facts.push({id:'check',title:'Chiếu vua',text:`Sau ${move.san}, vua đối phương bị chiếu. Đối thủ phải đưa vua ra khỏi bị chiếu bằng một nước hợp lệ trước khi thực hiện kế hoạch khác.`,arrows:king?after.attackers(king.square,own).map(source=>arrow(source,king.square,'Quân đang chiếu vua')):[]})
    return facts
  }catch{return []}
}

/** Initial highlights belong to the actual move, not a future acceptance position. */
export function initialTacticalFact(row:Pick<WebAnalysis,'fen_before'|'uci'>):TacticalFact|null{
  return positionMotifs(row.fen_before,row.uci).slice(0,4).find(fact=>fact.arrows.length>0)||null
}

export function tacticalExplanation(row:WebAnalysis,lines:PreparedVariation[]){
  const main=lines.find(line=>line.id==='played'),accepted=lines.find(line=>line.id==='acceptance'),other=lines.find(line=>line.id==='alternative'),ideas:TacticalIdea[]=[]
  if(main)for(const fact of positionMotifs(row.fen_before,row.uci))ideas.push({...fact,line:main,index:1,context:`Sau nước ${main.notation[0]}`})
  if(accepted&&accepted.moves.length>=2)for(const fact of positionMotifs(accepted.frames[1].fen,accepted.moves[1])){
    if(['fork','pin','discovered','mate','promotion','capture'].includes(fact.id))ideas.push({...fact,id:`acceptance-${fact.id}`,line:accepted,index:2,context:`Trong biến nhận quân, sau ${accepted.notation[1]}`})
  }
  let summary:string
  if(row.label.includes('brilliant')){
    summary=`Bạn chấp nhận cho đối thủ lấy vật chất, nhưng theo Stockfish, những gì nhận lại trong biến tiếp diễn đủ để giữ đánh giá ${evaluationText(row.cp_after,row.mate)}. Điểm hay nằm ở sự bù đắp sau khi thí, không chỉ ở việc bỏ quân.`
    if(accepted?.frames[2])summary+=` Cụ thể, nếu đối thủ chọn ${accepted.notation[0]}, bạn có ${accepted.notation[1]}; hãy bấm biến nhận quân để xem tiếp.`
    try{if(new Chess(row.fen_before).moves().length===1)summary='Đây là nước bắt buộc duy nhất ở vị trí này. Nhãn Brilliant đến từ kiểm tra thí quân và bù đắp của bộ nhận diện. '+summary}catch{/* Source replay validation handles invalid positions. */}
  }else if(row.label.includes('great'))summary=`Trong các lựa chọn Stockfish đã so sánh, ${row.san} đứng đầu với đánh giá ${evaluationText(row.cp_after,row.mate)}. ${other?`Nếu thay bằng ${other.frames[1].san}, đánh giá là ${evaluationText(other.cp,other.mate)}.`:'Điểm nổi bật là giữ được đánh giá tốt hơn phương án cạnh tranh đã xét.'} Great có thể là nước phòng thủ hoặc giữ thế, không nhất thiết là thí quân.`
  else summary='Xem nước đã đi cùng các biến engine để hiểu điều gì thay đổi trên bàn cờ.'
  return {summary,ideas:ideas.slice(0,4)}
}
