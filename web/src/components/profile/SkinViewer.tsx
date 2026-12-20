import { useEffect, useRef, useState } from 'react'
import type { SkinViewer as Viewer } from 'skinview3d'

const POSES = [
  { id: 'idle', label: 'Стоит' },
  { id: 'walk', label: 'Идёт' },
  { id: 'run', label: 'Бежит' },
  { id: 'wave', label: 'Машет' },
] as const
type Pose = (typeof POSES)[number]['id']

/** Скин игрока в 3D: крутится мышкой или пальцем. Без WebGL — обычная картинка скина. */
export default function SkinViewer({ nick, size = 260 }: { nick: string; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const [pose, setPose] = useState<Pose>('idle')
  const [broken, setBroken] = useState(false)
  const calm = document.documentElement.dataset.motion === 'reduced'

  useEffect(() => {
    let alive = true
    import('skinview3d')
      .then((s) => {
        if (!alive || !canvas.current) return
        const v = new s.SkinViewer({
          canvas: canvas.current,
          width: size,
          height: Math.round(size * 1.25),
          skin: `https://mc-heads.net/skin/${encodeURIComponent(nick)}`,
        })
        v.fov = 40
        v.zoom = 0.82
        // чуть развёрнут к зрителю; покрутить можно мышкой или пальцем
        v.playerObject.rotation.y = 0.5
        v.autoRotate = false
        v.controls.enableZoom = false
        v.animation = calm ? null : new s.IdleAnimation()
        viewer.current = v
      })
      .catch(() => setBroken(true))
    return () => {
      alive = false
      viewer.current?.dispose()
      viewer.current = null
    }
  }, [nick, size, calm])

  const choose = async (p: Pose) => {
    setPose(p)
    const s = await import('skinview3d')
    const v = viewer.current
    if (!v) return
    v.animation =
      p === 'walk' ? new s.WalkingAnimation() : p === 'run' ? new s.RunningAnimation() : p === 'wave' ? new s.WaveAnimation() : new s.IdleAnimation()
  }

  if (broken)
    return <img className="skin3d__img" src={`https://mc-heads.net/body/${encodeURIComponent(nick)}/${size}`} alt={nick} />
  return (
    <div className="skin3d">
      <canvas ref={canvas} className="skin3d__canvas" aria-label={`Скин ${nick}`} />
      <div className="skin3d__poses">
        {POSES.map((p) => (
          <button key={p.id} className={pose === p.id ? 'is-active' : ''} onClick={() => choose(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  )
}
