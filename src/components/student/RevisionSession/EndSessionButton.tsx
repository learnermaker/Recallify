interface EndSessionButtonProps {
  onClick: () => void;
  disabled?: boolean;
}

export default function EndSessionButton({ onClick, disabled }: EndSessionButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="px-5 py-2.5 rounded-xl bg-dark-elevated border border-dark-border text-surface-400 text-sm font-medium min-h-[48px] min-w-[48px] active:scale-[0.97] transition-transform disabled:opacity-40 disabled:pointer-events-none"
    >
      End Session
    </button>
  );
}
