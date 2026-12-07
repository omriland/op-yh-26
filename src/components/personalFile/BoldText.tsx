import { parseBoldSegments } from '../../lib/personalFileText'

type BoldTextProps = {
  text: string
}

export function BoldText({ text }: BoldTextProps) {
  const segments = parseBoldSegments(text)
  return (
    <p className="t-body personal-file-bold-text">
      {segments.map((segment, index) =>
        segment.bold ? (
          <strong key={index}>{segment.text}</strong>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </p>
  )
}
