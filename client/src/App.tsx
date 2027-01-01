import { useEffect, useRef } from "react";
import { GAME_BODY } from "./game/body";
import { initOnline } from "./online";
import { initArchitecture } from "./architecture";
import roleChicken from "./assets/role-chicken.webp";
import roleCivil from "./assets/role-civil.webp";
import roleEngineer from "./assets/role-engineer.webp";
import roleGuru from "./assets/role-guru.webp";
import roleBusty from "./assets/role-influencer-busty.webp";
import roleDance from "./assets/role-influencer-dance.webp";
import roleRich from "./assets/role-rich.webp";
import expoPoster from "./assets/expo-poster.jpg";
import travelExpo from "./assets/travel-expo.webp";
import evBustySubs from "./assets/event-busty-subs.webp";
import evBustySponsor from "./assets/event-busty-sponsor.webp";
import evBustyViral from "./assets/event-busty-viral.webp";
import evBustyOnlyfans from "./assets/event-busty-onlyfans.webp";
import evBustySugar from "./assets/event-busty-sugar.webp";
import evBustyMarry from "./assets/event-busty-marry.webp";
import evDanceGig from "./assets/event-dance-gig.webp";
import evDanceSugar from "./assets/event-dance-sugar.webp";
import evRichDad from "./assets/event-rich-dad.webp";
import evRichCrypto from "./assets/event-rich-crypto.webp";
import evRichCarshop from "./assets/event-rich-carshop.webp";
import evGuruSubs from "./assets/event-guru-subs.webp";
import evGuruLecture from "./assets/event-guru-lecture.webp";
import evGuruDaytrade from "./assets/event-guru-daytrade.webp";
import evChickenBranch from "./assets/event-chicken-branch.webp";
import evChickenRecipe from "./assets/event-chicken-recipe.webp";
import evChickenContest from "./assets/event-chicken-contest.webp";
import evDanceTender from "./assets/event-dance-tender.webp";
import evDanceViral from "./assets/event-dance-viral.webp";
import evDanceMarry from "./assets/event-dance-marry.webp";
import evDateEngineer from "./assets/event-date-engineer.webp";
import evDateCivil from "./assets/event-date-civil.webp";
import evDateRich from "./assets/event-date-rich.webp";
import evDateGuru from "./assets/event-date-guru.webp";
import evDateChicken from "./assets/event-date-chicken.webp";

/* The game UI/engine is the original Dominate TW Stock (same-device
   2-8P + vs CPU), mounted verbatim; online.ts layers room-code
   multiplayer, spectating and disconnect takeover on top. */
export function App() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const engine = await import("./game/engine.js");
      initOnline(engine.__game, {
        engineer: roleEngineer,
        civil: roleCivil,
        rich: roleRich,
        guru: roleGuru,
        chicken: roleChicken,
        "influencer-busty": roleBusty,
        "influencer-dance": roleDance,
        "expo-poster": expoPoster,
        "travel-expo": travelExpo,
        "event-busty-subs": evBustySubs,
        "event-busty-sponsor": evBustySponsor,
        "event-busty-viral": evBustyViral,
        "event-busty-onlyfans": evBustyOnlyfans,
        "event-busty-sugar": evBustySugar,
        "event-busty-marry": evBustyMarry,
        "event-dance-gig": evDanceGig,
        "event-dance-sugar": evDanceSugar,
        "event-rich-dad": evRichDad,
        "event-rich-crypto": evRichCrypto,
        "event-rich-carshop": evRichCarshop,
        "event-guru-subs": evGuruSubs,
        "event-guru-lecture": evGuruLecture,
        "event-guru-daytrade": evGuruDaytrade,
        "event-chicken-branch": evChickenBranch,
        "event-chicken-recipe": evChickenRecipe,
        "event-chicken-contest": evChickenContest,
        "event-dance-tender": evDanceTender,
        "event-dance-viral": evDanceViral,
        "event-dance-marry": evDanceMarry,
        "event-date-engineer": evDateEngineer,
        "event-date-civil": evDateCivil,
        "event-date-rich": evDateRich,
        "event-date-guru": evDateGuru,
        "event-date-chicken": evDateChicken,
      });
      initArchitecture();
      /* Role gallery was rendered before image sources were mapped. */
      engine.__game.renderGallery();
      engine.__game.renderSetup();
    })();
  }, []);
  return <div dangerouslySetInnerHTML={{ __html: GAME_BODY }} />;
}
