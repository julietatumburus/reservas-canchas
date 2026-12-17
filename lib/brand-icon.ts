// Logo de MiCancha (la pelota) como SVG, para favicon e íconos de la app.
export const BALL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><radialGradient id="g" cx="32%" cy="28%" r="80%"><stop offset="0" stop-color="#f3ffb0"/><stop offset="0.52" stop-color="#c2e636"/><stop offset="1" stop-color="#93b81d"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g)"/><path d="M17 18 C 46 42, 46 58, 17 82" stroke="#ffffff" stroke-opacity="0.92" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M83 18 C 54 42, 54 58, 83 82" stroke="#ffffff" stroke-opacity="0.92" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`;

export const BALL_DATA_URL = `data:image/svg+xml;base64,${Buffer.from(BALL_SVG).toString("base64")}`;
