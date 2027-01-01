"use client"

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react"

import styles from "../build.module.css"

interface Glyph {
  char: string
  label: string
  path: string
  holes: ReadonlyArray<readonly [number, number]>
}

const GLYPHS: Record<string, Glyph> = {
  B: {
    char: "B",
    label: "b",
    path: "M0 6H24V36H0Z M6 12H18V18H6Z M6 24H18V30H6Z",
    holes: [
      [6, 12],
      [6, 24],
    ],
  },
  U: {
    char: "U",
    label: "u",
    path: "M0 6H6V30H18V6H24V36H0Z",
    holes: [],
  },
  I: {
    char: "I",
    label: "i",
    path: "M0 6H24V12H15V30H24V36H0V30H9V12H0Z",
    holes: [],
  },
  L: {
    char: "L",
    label: "l",
    path: "M0 6H6V30H24V36H0Z",
    holes: [],
  },
  D: {
    char: "D",
    label: "d",
    path: "M0 6H24V36H0Z M6 12H18V30H6Z",
    holes: [[6, 12]],
  },
}

const ORDER = ["B", "U", "I", "L", "D"] as const

interface DragState {
  pointerId: number
  from: number
  startX: number
  startY: number
  active: boolean
}

function glyph(label: string): Glyph {
  const found = GLYPHS[label]
  if (!found) throw new Error(`missing glyph ${label}`)
  return found
}

export function Wordmark() {
  const [order, setOrder] = useState<string[]>([...ORDER])
  const [picked, setPicked] = useState<number | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const [status, setStatus] = useState("")
  const containerRef = useRef<HTMLFieldSetElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const snapshotRef = useRef<string[]>([...ORDER])
  const baseId = useId().replaceAll(":", "")
  const helpId = `build-wordmark-help-${baseId}`

  function reorder(from: number, to: number): boolean {
    if (from === to || to < 0 || to >= order.length) return false
    setOrder((previous) => {
      const next = [...previous]
      const [moved] = next.splice(from, 1)
      if (moved !== undefined) next.splice(to, 0, moved)
      return next
    })
    return true
  }

  function gridColumnCount(): number {
    const container = containerRef.current
    if (!container) return 1
    const columns = getComputedStyle(container)
      .gridTemplateColumns.split(" ")
      .filter((part) => part.trim().length > 0)
    return Math.max(columns.length, 1)
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>, from: number) {
    if (event.pointerType === "mouse" && event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      from,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    }
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (!drag.active) {
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      if (dx * dx + dy * dy < 16) return
      drag.active = true
      setDragging(drag.from)
      setPicked(null)
    }
  }

  function onPointerUp(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    setDragging(null)
    if (!drag.active) return

    const options =
      containerRef.current?.querySelectorAll<HTMLElement>(
        "[data-letter-option]",
      ) ?? []
    let target = drag.from
    let best = Number.POSITIVE_INFINITY
    options.forEach((option, index) => {
      const rect = option.getBoundingClientRect()
      const dx = event.clientX - (rect.left + rect.width / 2)
      const dy = event.clientY - (rect.top + rect.height / 2)
      const distance = dx * dx + dy * dy
      if (distance < best) {
        best = distance
        target = index
      }
    })
    const letter = glyph(order[drag.from] ?? "B")
    if (reorder(drag.from, target)) {
      setStatus(`Dropped ${letter.label} at position ${target + 1}`)
    }
  }

  function onPointerCancel(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(null)
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const label = glyph(order[index] ?? "B")
    const key = event.key
    const isPickKey = key === " " || key === "Enter"

    if (isPickKey) {
      event.preventDefault()
      if (picked === null) {
        snapshotRef.current = [...order]
        setPicked(index)
        setStatus(`Picked up ${label.label} at position ${index + 1}`)
      } else {
        setPicked(null)
        setStatus(`Dropped ${label.label} at position ${index + 1}`)
      }
      return
    }

    if (key === "Escape" && picked !== null) {
      event.preventDefault()
      setOrder(snapshotRef.current)
      setPicked(null)
      setStatus(
        `Cancelled. ${label.label} is back at position ${Math.max(snapshotRef.current.indexOf(order[index] ?? "B"), 0) + 1}`,
      )
      return
    }

    const columnCount = gridColumnCount()
    let delta = 0
    if (key === "ArrowLeft") delta = -1
    else if (key === "ArrowRight") delta = 1
    else if (key === "ArrowUp") delta = -columnCount
    else if (key === "ArrowDown") delta = columnCount

    if (delta === 0) return
    if (picked === null && !event.altKey) return
    event.preventDefault()
    const target = index + delta
    if (reorder(index, target)) {
      if (picked !== null) setPicked(target)
      setStatus(`Moved ${label.label} to position ${target + 1}`)
    }
  }

  return (
    <div className={styles.wordmark}>
      <fieldset
        ref={containerRef}
        className={styles.wordmarkGrid}
        aria-label="Build wordmark letters"
        aria-describedby={helpId}
      >
        {order.map((label, index) => {
          const item = glyph(label)
          const pickedUp = picked === index
          const isDragging = dragging === index
          return (
            <button
              key={label}
              type="button"
              data-letter-option=""
              className={[
                styles.wordmarkLetter,
                pickedUp ? styles.wordmarkPicked : "",
                isDragging ? styles.wordmarkDragging : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-label={`${item.label}, position ${index + 1} of ${order.length}`}
              aria-pressed={pickedUp}
              onPointerDown={(event) => {
                onPointerDown(event, index)
              }}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onKeyDown={(event) => {
                onKeyDown(event, index)
              }}
            >
              <svg
                viewBox="0 0 24 42"
                width="100%"
                height="100%"
                aria-hidden="true"
              >
                <defs>
                  <pattern
                    id={`wm-hatch-${baseId}-${item.label}`}
                    width="2.4"
                    height="2.4"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="2.4"
                      stroke="currentColor"
                      strokeWidth="0.35"
                      strokeOpacity="0.5"
                    />
                  </pattern>
                </defs>
                <path
                  d={item.path}
                  fill={`url(#wm-hatch-${baseId}-${item.label})`}
                  fillRule="evenodd"
                  stroke="currentColor"
                  strokeWidth="0.8"
                  strokeOpacity="0.65"
                />
                {[[0, 6], [24, 6], [24, 36], [0, 36], ...item.holes].map(
                  ([x, y]) => (
                    <rect
                      key={`${x}-${y}`}
                      x={(x ?? 0) - 0.7}
                      y={(y ?? 0) - 0.7}
                      width="1.4"
                      height="1.4"
                      fill="var(--bg)"
                      stroke="currentColor"
                      strokeWidth="0.35"
                    />
                  ),
                )}
              </svg>
            </button>
          )
        })}
      </fieldset>
      <span className={styles.srOnly} id={helpId}>
        Drag a letter to move it. With the keyboard, press Space to pick up a
        letter, the arrow keys to move it and Space to drop it, or Alt and an
        arrow key to move it at once.
      </span>
      <output className={styles.srOnly} aria-live="polite">
        {status}
      </output>
    </div>
  )
}
