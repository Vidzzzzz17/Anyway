type BrandMarkProps = {
  compact?: boolean;
  large?: boolean;
};

export function BrandMark({ compact = false, large = false }: BrandMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={`brand-lockup${large ? " brand-lockup-large" : ""}${compact ? " brand-lockup-compact" : ""}`}
    >
      {compact ? (
        <img className="brand-monogram" src="/images/anyway-mark.png" alt="" width={28} height={28} />
      ) : (
        <img
          className="brand-wordmark"
          src="/images/anyway-wordmark.png"
          alt=""
          width={1704}
          height={492}
        />
      )}
    </span>
  );
}
