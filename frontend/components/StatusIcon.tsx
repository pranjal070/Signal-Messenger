import { AlertCircle, CircleCheck, CircleDashed } from "lucide-react";
import type { MessageStatus } from "@/types";

const LABEL: Record<MessageStatus, string> = { sending: "Sending…", failed: "Failed to send", sent: "Sent", delivered: "Delivered", read: "Read" };

/** Signal-style receipts: dashed circle = sending, circled check = sent, two = delivered, two filled = read. */
export function StatusIcon({ status, className = "" }: { status: MessageStatus; className?: string }) {
  const cls = `h-3.5 w-3.5 ${className}`;
  const icon =
    status === "sending" ? <CircleDashed className={`${cls} opacity-70`} /> :
    status === "failed" ? <AlertCircle className="h-3.5 w-3.5 text-red-300" /> :
    status === "sent" ? <CircleCheck className={`${cls} opacity-80`} /> :
    status === "delivered" ? <span className="inline-flex"><CircleCheck className={`${cls} opacity-80`} /><CircleCheck className={`${cls} -ml-2 opacity-80`} /></span> :
    <span className="inline-flex"><CircleCheck className={`${cls} fill-white/30`} strokeWidth={2.5} /><CircleCheck className={`${cls} -ml-2 fill-white/30`} strokeWidth={2.5} /></span>;
  return <span title={LABEL[status]} aria-label={LABEL[status]} className="inline-flex">{icon}</span>;
}
