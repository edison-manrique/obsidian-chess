import { getPieceSvgUrl } from '../mods/pieceSprites';
import { BLACK_BIT, COLOR_BLACK, type PlayerColor } from '../mods/types';

export function ChessPieceSvg(props: {
  pieceType: number;
  color: PlayerColor;
  size?: number;
}) {
  const code = () => (props.color === COLOR_BLACK ? BLACK_BIT | props.pieceType : props.pieceType);
  const size = () => props.size ?? 20;

  return (
    <img
      src={getPieceSvgUrl(code())}
      width={size()}
      height={size()}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{
        display: 'block',
        'object-fit': 'contain',
        'user-select': 'none',
        filter:
          props.color === COLOR_BLACK
            ? 'drop-shadow(0 0 1px rgba(244, 224, 172, 0.58))'
            : undefined,
      }}
    />
  );
}
