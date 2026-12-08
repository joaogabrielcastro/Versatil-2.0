/**
 * Painel visual da tela de login: ilustração original (barra com anilhas) em
 * SVG, sem foto nem arquivo externo. Só decoração: escondido de leitores de tela.
 */
export function LoginShowcase({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-hidden
      className={`relative overflow-hidden bg-zinc-950 text-white ${compact ? "h-40" : "h-full min-h-screen"}`}
      style={{
        backgroundImage:
          "radial-gradient(ellipse 70% 55% at 75% 30%, rgba(196,30,58,0.45), transparent 70%), radial-gradient(ellipse 60% 50% at 10% 100%, rgba(196,30,58,0.25), transparent 70%)",
      }}
    >
      {/* Grade de pontos, como o piso emborrachado da sala de musculação. */}
      <svg className="absolute inset-0 h-full w-full opacity-[0.12]">
        <defs>
          <pattern
            id="login-dots"
            width="22"
            height="22"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1.2" fill="white" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#login-dots)" />
      </svg>

      <svg
        viewBox="0 0 640 320"
        className={`absolute left-1/2 -translate-x-1/2 ${
          compact
            ? "top-1/2 w-[115%] -translate-y-1/2 opacity-80"
            : "top-[5%] w-[100%]"
        } -rotate-[10deg]`}
      >
        <Barbell />
      </svg>

      {compact ? null : (
        <div className="absolute inset-x-0 bottom-0 p-10 xl:p-14">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-red-400">
            Versátil Academia
          </p>
          <p className="mt-4 max-w-md text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">
            Alunos, mensalidades e catraca no mesmo lugar.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-zinc-300">
            <li>— Recepção sem planilha</li>
            <li>— Cobrança do dia em uma lista</li>
            <li>— Acesso liberado só para quem está em dia</li>
          </ul>
        </div>
      )}
    </div>
  );
}

function Plate({
  x,
  h,
  w,
  fill,
}: {
  x: number;
  h: number;
  w: number;
  fill: string;
}) {
  return (
    <g>
      <rect
        x={x}
        y={160 - h / 2}
        width={w}
        height={h}
        rx={w / 2.6}
        fill={fill}
      />
      <rect
        x={x + w * 0.28}
        y={160 - h / 2 + 10}
        width={w * 0.44}
        height={h - 20}
        rx={w / 5}
        fill="none"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="2"
      />
    </g>
  );
}

function Barbell() {
  const red = "#c41e3a";
  const dark = "#27272a";
  const steel = "#3f3f46";
  return (
    <g>
      {/* barra */}
      <rect x="20" y="153" width="600" height="14" rx="7" fill="#a1a1aa" />
      <rect
        x="20"
        y="153"
        width="600"
        height="5"
        rx="2.5"
        fill="#e4e4e7"
        opacity="0.5"
      />
      {/* recartilhado no meio */}
      {Array.from({ length: 18 }, (_, i) => (
        <line
          key={i}
          x1={250 + i * 8}
          y1="154"
          x2={256 + i * 8}
          y2="166"
          stroke="#71717a"
          strokeWidth="1.5"
        />
      ))}
      {/* lado esquerdo */}
      <rect x="168" y="146" width="14" height="28" rx="3" fill="#d4d4d8" />
      <Plate x={128} h={250} w={38} fill={red} />
      <Plate x={96} h={200} w={30} fill={dark} />
      <Plate x={72} h={150} w={22} fill={steel} />
      <rect x="58" y="148" width="12" height="24" rx="3" fill="#d4d4d8" />
      {/* lado direito */}
      <rect x="458" y="146" width="14" height="28" rx="3" fill="#d4d4d8" />
      <Plate x={474} h={250} w={38} fill={red} />
      <Plate x={514} h={200} w={30} fill={dark} />
      <Plate x={546} h={150} w={22} fill={steel} />
      <rect x="570" y="148" width="12" height="24" rx="3" fill="#d4d4d8" />
    </g>
  );
}
