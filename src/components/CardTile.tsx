import type { CSSProperties, KeyboardEvent } from 'react';
import { CARD_MAP } from '../../shared/cards';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface CardTileProps {
  cardId: string;
  size?: CardSize;
  onClick?: () => void;
  selected?: boolean;
  disabled?: boolean;
  dimmed?: boolean;
  locked?: boolean;
  className?: string;
  count?: number;
  showCost?: boolean;
  title?: string;
  testId?: string;
}

export function CardTile({
  cardId,
  size = 'md',
  onClick,
  selected = false,
  disabled = false,
  dimmed = false,
  locked = false,
  className = '',
  count,
  showCost = true,
  title,
  testId,
}: CardTileProps) {
  const card = CARD_MAP[cardId];
  if (!card) {
    return (
      <div className={`card-tile size-${size} card-missing ${className}`} aria-label="Unknown card">
        <div className="card-art">
          <span className="card-emoji">❔</span>
        </div>
        <div className="card-name">Unknown</div>
      </div>
    );
  }

  const clickable = Boolean(onClick) && !disabled && !locked;
  const style = {
    '--card-c1': card.color,
    '--card-c2': card.accent,
  } as CSSProperties;
  const classes = [
    'card-tile',
    `size-${size}`,
    `rarity-${card.rarity}`,
    `type-${card.type}`,
    selected ? 'selected' : '',
    disabled ? 'disabled' : '',
    dimmed ? 'dimmed' : '',
    locked ? 'locked' : '',
    clickable ? 'clickable' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const label = title ?? `${card.name}, ${card.cost} elixir. ${card.tagline}. ${card.description}`;

  const content = (
    <>
      <div className="card-art">
        <span className="card-glow" aria-hidden="true" />
        <span className="card-emoji" aria-hidden="true">{card.emoji}</span>
        <span className="card-ornament" aria-hidden="true" />
        {showCost && (
          <span className="elixir-cost" aria-label={`${card.cost} elixir`}>
            {card.cost}
          </span>
        )}
        {locked && <span className="card-lock" aria-hidden="true">🔒</span>}
        {count !== undefined && count > 1 && <span className="card-count">×{count}</span>}
      </div>
      <div className="card-name">{card.name}</div>
    </>
  );

  if (clickable) {
    return (
      <button type="button" className={classes} style={style} onClick={onClick} aria-label={label} aria-pressed={selected} title={title ?? `${card.name} · ${card.cost} elixir`} data-testid={testId} data-card-id={card.id}>
        {content}
      </button>
    );
  }

  return (
    <div
      className={classes}
      style={style}
      role={onClick ? 'button' : undefined}
      aria-label={label}
      aria-disabled={disabled || locked || undefined}
      aria-pressed={onClick ? selected : undefined}
      data-testid={testId}
      data-card-id={card.id}
      title={title ?? `${card.name} · ${card.cost} elixir — ${card.tagline}`}
      tabIndex={onClick && !disabled && !locked ? 0 : undefined}
      onClick={onClick && !disabled && !locked ? onClick : undefined}
      onKeyDown={
        onClick && !disabled && !locked
          ? (e: KeyboardEvent<HTMLDivElement>) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      {content}
    </div>
  );
}

export function CardBack({ size = 'md', className = '' }: { size?: CardSize; className?: string }) {
  return (
    <div className={`card-back size-${size} ${className}`} aria-label="Hidden card">
      <div className="card-back-inner">
        <span>♛</span>
      </div>
    </div>
  );
}

export function ElixirIcon() {
  return <span className="elixir-icon" aria-hidden="true">💧</span>;
}
