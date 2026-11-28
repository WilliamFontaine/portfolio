// The ridge is one move then cubic segments: every segment's last pair is a point of the line.
export function anchors(d: string) {
  const numbers = d.match(/-?[\d.]+/g)!.map(Number)
  const points: [number, number][] = [[numbers[0]!, numbers[1]!]]
  for (let i = 2; i + 5 < numbers.length; i += 6) points.push([numbers[i + 4]!, numbers[i + 5]!])
  return points
}
