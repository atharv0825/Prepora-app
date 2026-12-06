import { routes } from "@/lib/routes";
import { ModuleStage } from "./module-stage";
import { Reveal } from "./reveal";
import { IeltsWord } from "./ielts-word";

/** The modules section: heading, then the four modules one at a time (module-stage.tsx). */
export function ModulesGrid() {
  const anchor = routes.modules.split("#")[1];
  return (
    <section id={anchor} className="container-page scroll-mt-20 overflow-x-clip pt-20 pb-0 sm:pt-28">
      <Reveal className="max-w-2xl">
        <p className="text-eyebrow text-muted-foreground uppercase">Modules</p>
        <h2 className="mt-3 text-h1">All four <IeltsWord /> skills, one coach.</h2>
      </Reveal>
      <ModuleStage />
    </section>
  );
}
