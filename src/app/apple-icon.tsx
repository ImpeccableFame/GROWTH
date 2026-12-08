import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: "#24252a", borderRadius: 40 }}>
      <svg width="112" height="112" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M45 17c-13 1-22 5-24 15-2 8 5 14 12 11 10-4 11-17 12-26ZM20 45c4-9 11-15 22-20" stroke="#d9f45b" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5"/>
      </svg>
    </div>,
    size,
  );
}
