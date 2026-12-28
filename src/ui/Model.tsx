import { useMutation, useQuery } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { Download } from "pixelarticons/react";
import { downloading, getModel, modelMB, modelQuery, speechModel } from "../engine/model.ts";
import { errorText, messages, useI18n } from "../i18n/index.ts";
import { toast } from "../lib/toast.ts";

/** Is the chosen speech model on this device? Undefined until it is known. */
export const useModel = () => useQuery(modelQuery(useSelector(speechModel))).data;

/** What the model is for, and getting it now. Nothing if it is already here. */
export function GetModel() {
  const { t } = useI18n(), have = useModel(), done = useSelector(downloading), model = useSelector(speechModel);
  const get = useMutation({
    networkMode: "always", mutationFn: getModel,
    onSuccess: (kept) => toast(kept ? messages().modelReady : messages().modelNotKept, undefined, kept ? 5000 : 15_000),
    // It fails with the message of the engine
    onError: (e: { code?: Parameters<typeof errorText>[0] }) => toast(errorText(e.code ?? "server")),
  });
  if (done === null && have !== false) return null;
  const mb = modelMB(model);
  if (done !== null) return <label className="wide">{t.downloading(Math.round(done * mb), mb)}<progress value={done} /></label>;
  return <><p>{t.emptyModel(mb)}</p><button className="fit" onClick={() => get.mutate()}><Download />{t.getModel}</button></>;
}
