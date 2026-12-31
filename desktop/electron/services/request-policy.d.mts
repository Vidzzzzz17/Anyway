export function promptOnly(request: string): boolean;
export function literalFile(request: string): { fileName: string; content: string } | null;
export function requestPolicy(request: string, mode: "Plan" | "Agent", privateMode?: boolean): {
  isolated: boolean; readOnly: boolean; literal: ReturnType<typeof literalFile>;
};
