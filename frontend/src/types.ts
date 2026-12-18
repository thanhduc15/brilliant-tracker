export type Game = {
  id: string; username: string; url: string; white: string; black: string;
  player_color: 'white' | 'black'; rating: number | null; opponent_rating: number | null;
  result: string; end_time: number; time_class: string; rules: string;
  opening: string; eco: string; status: string; error: string | null;
}
export type MoveAnalysis = {
  game_id: string; ply: number; san: string; uci: string; label: string; verified: boolean;
  fen_before: string; fen_after: string; cp_before: number; cp_after: number;
  loss: number; gap: number; sacrifice: number; depth: number; mate: number | null;
  pv: string[]; explanation: string;
  evidence: { version: string; verification_depth?: number; requested_depth?: number; accepted_lines?: {capture:string;cp:number;depth:number;pv:string[]}[] };
}
export type CollectionMove = MoveAnalysis & Pick<Game, 'url'|'white'|'black'|'player_color'|'rating'|'end_time'|'time_class'|'opening'|'eco'>
export type Frame = { ply: number; fen: string; san: string; uci: string; analysis?: MoveAnalysis }
export type GameDetail = Game & { pgn: string; frames: Frame[] }
export type Job = {id:string;username:string;kind:string;status:string;completed:number;total:number;detail:string;error:string|null;created_at:string}
export type Stats = { games:number;analyzed:number;pending:number;errors:number;skipped:number;wins:number;draws:number;losses:number;
  labels: Record<string,number>; rating_history:{end_time:number;rating:number;time_class:string}[];
  openings:{eco:string;opening:string;games:number;wins:number;draws:number;losses:number}[] }
export type Health = {status:string;engine_available:boolean;database:string;detector_version:string}
export type Account = {username:string;games:number;synced_at:string|null}
export type Settings = {fast_depth:number;verify_depth:number;fast_time:number;verify_time:number;threads:number;hash_mb:number}
export type PageResult<T> = {items:T[];total:number;page:number;limit:number}
