export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {method:body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : {'Content-Type':'application/json'},
    body:body === undefined ? undefined : JSON.stringify(body), signal:AbortSignal.timeout(35000)})
  if (!response.ok) {
    const error = await response.json().catch(() => ({detail:'Máy chủ không phản hồi.'}))
    throw new Error(typeof error.detail === 'string' ? error.detail : Array.isArray(error.detail) ? error.detail.map((e:{msg:string})=>e.msg).join(' · ') : 'Không thể thực hiện yêu cầu.')
  }
  return response.json()
}
export const date = (seconds:number) => new Date(seconds*1000).toLocaleDateString('vi-VN')
export const num = (n:number) => n.toLocaleString('vi-VN')
export const labels:Record<string,string> = {brilliant:'Brilliant',great:'Great',candidate_brilliant:'Ứng viên Brilliant',candidate_great:'Ứng viên Great',best:'Tốt nhất',good:'Tốt',inaccuracy:'Thiếu chính xác',mistake:'Sai lầm',blunder:'Sai lầm nghiêm trọng'}
export const statuses:Record<string,string> = {queued:'Đang chờ',running:'Đang chạy',paused:'Tạm dừng',cancelled:'Đã hủy',completed:'Hoàn tất',failed:'Lỗi',pending:'Chưa phân tích',analyzed:'Đã phân tích',skipped:'Bỏ qua',error:'Lỗi PGN'}
export const resultNames:Record<string,string> = {win:'Thắng',draw:'Hòa',loss:'Thua',unknown:'Không rõ'}
export const defaults = {fast_depth:12,verify_depth:18,fast_time:0.3,verify_time:2,threads:1,hash_mb:128}
