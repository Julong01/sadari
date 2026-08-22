/**
 * Tesseract.js(WASM) OCR 래퍼. `capture.ts`처럼 브라우저 API(여기선 WASM 워커)에만
 * 붙어 있어서 유닛 테스트 대상이 아니다 — 순수 로직(텍스트 맞추기)은 `textMatch.ts`에 있다.
 *
 * 워커 하나를 계속 재사용한다 — 크롭마다 새로 띄우면(모델 로딩 포함) 느리다. 여러
 * 컴포넌트가 동시에 불러도 초기화는 한 번만 나가게 프로미스를 공유한다(iconHashCache.ts와
 * 같은 패턴).
 */
import { createWorker, PSM, type Worker } from 'tesseract.js'

let workerPromise: Promise<Worker> | null = null

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker('eng+kor')
      .then(async (worker) => {
        // 실제 로딩화면 캡쳐로 실측한 결과 — 기본 PSM(AUTO, 문단 구조를 찾으려 함)으론
        // 챔프명·소환사명 두 줄짜리 작은 크롭에서 거의 아무것도 못 읽었다("미정"만
        // 뜨던 원인). "이 영역은 통째로 한 덩어리 텍스트다"로 알려주는
        // SINGLE_BLOCK으로 바꾸니 정확히 읽혔다 — 빠뜨렸던 설정이라 여기서 고정한다.
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
        return worker
      })
      .catch((e) => {
        workerPromise = null
        throw e
      })
  }
  return workerPromise
}

/**
 * 크롭 이미지에서 텍스트를 읽는다. 실패해도(모델 로딩 실패, 네트워크 등) 예외를 던지지
 * 않고 빈 문자열을 준다 — 호출하는 쪽(loadingScreenMatch.ts)이 "인식 안 됨"으로 그냥
 * 넘어가면 되게. 소환사명/챔피언명은 짧은 단어라 페이지 세그멘테이션을 "한 줄" 위주로
 * 잡아도 되지만, 로딩화면은 챔피언명 줄과 소환사명 줄이 같이 크롭될 수 있어 기본
 * 세그멘테이션(여러 줄)을 그대로 둔다.
 */
/**
 * 캘리브레이션 박스는 게임 UI 원본 해상도 그대로라 글자가 작다 — 실측(실제 로딩화면
 * 캡쳐)으로 확인한 결과, 원본 크기 그대로 넘기면 Tesseract가 거의 못 읽고 3~4배로
 * 키운 다음 넘기면 정확히 읽는다(그레이스케일은 있으면 좀 더 낫지만 업스케일이
 * 훨씬 크게 좌우한다). 그래서 항상 3배로 키우고 그레이스케일까지 적용해서 넘긴다.
 */
const UPSCALE = 3

export async function recognizeText(source: CanvasImageSource & { width: number; height: number }): Promise<string> {
  try {
    const worker = await getWorker()
    const canvas = document.createElement('canvas')
    canvas.width = source.width * UPSCALE
    canvas.height = source.height * UPSCALE
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    ctx.filter = 'grayscale(1)'
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    const { data } = await worker.recognize(canvas)
    return data.text.trim()
  } catch {
    return ''
  }
}

/** 앱 종료/패널 닫을 때 명시적으로 부르진 않는다 — 워커를 계속 살려두는 게 재사용에 유리하다. */
export async function terminateOcr(): Promise<void> {
  if (!workerPromise) return
  const worker = await workerPromise
  workerPromise = null
  await worker.terminate()
}
