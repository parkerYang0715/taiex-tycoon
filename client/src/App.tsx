import { useEffect, useRef } from "react";
import { GAME_BODY } from "./game/body";
import { initOnline } from "./online";
import { initArchitecture } from "./architecture";
import { IMAGES } from "./images";

/* The game UI/engine is the original Dominate TW Stock (same-device
   2-8P + vs CPU), mounted verbatim; online.ts layers room-code
   multiplayer, spectating and disconnect takeover on top.
   Images come from images.ts as embedded data URIs, not separate
   static files, so the art is inside the bundle wherever this
   code is published or copied. */
export function App() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const engine = await import("./game/engine.js");
      initOnline(engine.__game, IMAGES);
      initArchitecture();
      /* Role gallery was rendered before image sources were mapped. */
      engine.__game.renderGallery();
      engine.__game.renderSetup();
    })();
  }, []);
  return <div dangerouslySetInnerHTML={{ __html: GAME_BODY }} />;
}
