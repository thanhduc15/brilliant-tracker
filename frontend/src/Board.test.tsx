import { fireEvent,render,screen,cleanup } from '@testing-library/react'
import { afterEach,describe,expect,it,vi } from 'vitest'
import { Chess } from 'chess.js'
import { Board,START_FEN,squarePoint } from './Board'
import { Replay } from './Replay'
import type { GameDetail } from './types'

afterEach(cleanup)
describe('interactive board',()=>{
  it('plays legal moves and rejects illegal moves',()=>{
    const onMove=vi.fn()
    render(<Board fen={START_FEN} interactive onMove={onMove}/>)
    fireEvent.click(screen.getByRole('button',{name:'e2 trắng tốt'}))
    fireEvent.click(screen.getByRole('button',{name:'e5'}))
    expect(onMove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button',{name:'e2 trắng tốt'}))
    fireEvent.click(screen.getByRole('button',{name:'e4'}))
    expect(new Chess(onMove.mock.calls[0][0]).get('e4')).toEqual({type:'p',color:'w'})
  })
  it('allows choosing an underpromotion',()=>{
    const onMove=vi.fn()
    render(<Board fen="7k/P7/8/8/8/8/8/7K w - - 0 1" interactive onMove={onMove}/>)
    fireEvent.click(screen.getByRole('button',{name:'a7 trắng tốt'}))
    fireEvent.click(screen.getByRole('button',{name:'a8'}))
    fireEvent.click(screen.getByRole('button',{name:'Phong cấp mã'}))
    expect(new Chess(onMove.mock.calls[0][0]).get('a8')).toEqual({type:'n',color:'w'})
  })
  it('does not change a locked replay position',()=>{
    const onMove=vi.fn()
    render(<Board fen={START_FEN} onMove={onMove}/>)
    fireEvent.click(screen.getByRole('button',{name:'e2 trắng tốt'}))
    fireEvent.click(screen.getByRole('button',{name:'e4'}))
    expect(onMove).not.toHaveBeenCalled()
  })
  it('flips arrow coordinates with the board without blocking legal moves',()=>{
    expect(squarePoint('e2')).toEqual([450,650]);expect(squarePoint('e2',true)).toEqual([350,150])
    const onMove=vi.fn(),arrows=[{from:'e2',to:'e4',label:'Stockfish: e4'}],view=render(<Board fen={START_FEN} arrows={arrows} interactive onMove={onMove}/>)
    const svg=screen.getByRole('img',{name:'Mũi tên phân tích Stockfish'})
    expect(svg.querySelector('g[data-from="e2"] path')).toHaveAttribute('d',expect.stringContaining('M 450 650'))
    view.rerender(<Board fen={START_FEN} arrows={arrows} flipped interactive onMove={onMove}/>)
    expect(svg.querySelector('g[data-from="e2"] path')).toHaveAttribute('d',expect.stringContaining('M 350 150'))
    fireEvent.click(screen.getByRole('button',{name:'e2 trắng tốt'}));fireEvent.click(screen.getByRole('button',{name:'e4'}))
    expect(onMove).toHaveBeenCalledTimes(1)
  })
})
it('replays moves and returns from an exploration branch',()=>{
  const chess=new Chess(),frames=[{ply:0,fen:chess.fen(),san:'Bắt đầu',uci:''}]
  chess.move('e4');frames.push({ply:1,fen:chess.fen(),san:'e4',uci:'e2e4'})
  const game={id:'test',white:'tester',black:'opponent',player_color:'white',frames,end_time:0,time_class:'blitz',eco:'C20',opening:'King Pawn',url:'https://www.chess.com/game/live/1'} as GameDetail
  render(<Replay game={game}/>)
  fireEvent.click(screen.getByRole('button',{name:'Nước tiếp'}))
  expect(screen.getByText('1 / 1')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'e4 trắng tốt'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Thử một biến khác'}))
  fireEvent.click(screen.getByRole('button',{name:'e7 đen tốt'}))
  fireEvent.click(screen.getByRole('button',{name:'e5'}))
  expect(screen.getByRole('button',{name:'e5 đen tốt'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Trở về vị trí ván đấu'}))
  expect(screen.getByRole('button',{name:'e7 đen tốt'})).toBeInTheDocument()
})
