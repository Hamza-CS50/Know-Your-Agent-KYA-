import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export function CodeBlock({
  code,
  label,
  maxHeight = 'max-h-72',
}: {
  code: string;
  label?: string;
  maxHeight?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="border border-white/[0.09] rounded-md bg-[#0A0B0E] overflow-hidden min-w-0">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/[0.07] bg-[#12151B]">
        <span className="font-mono text-[11px] text-[#6C7486] truncate">{label ?? 'snippet'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 font-mono text-[11px] text-[#9BA3B4] hover:text-[#ECEEF2] transition-colors cursor-pointer shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-[#2FBE7A]" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre
        className={`p-3 font-mono text-[11.5px] leading-5 text-[#C9D1DE] overflow-x-auto ${maxHeight} overflow-y-auto`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
