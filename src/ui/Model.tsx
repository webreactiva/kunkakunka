import { useMutation, useQuery } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { Download } from "pixelarticons/react";
import { downloading, getModel, MODEL_MB, modelQuery } from "../engine/model.ts";
import { errorText, messages, useI18n } from "../i18n/index.ts";
import { codeOf } from "../lib/net.ts";
import { toast } from "../lib/toast.ts";

/** Is the speech model on this device? Undefined until it is known. */
export const useModel = () => useQuery(modelQuery).data;

/** What the model is for, and getting it now. Nothing if it is already here. */
export function GetModel() {
  const { t } = useI18n(), have = useModel(), done = useSelector(downloading);
  const get = useMutation({
    networkMode: "always", mutationFn: getModel,
    onSuccess: (kept) => toast(kept ? messages().modelReady : messages().modelNotKept, undefined, kept ? 5000 : 15_000),
    onError: (e) => toast(errorText(codeOf(e))),
  });
  if (done !== null) return <label className="wide">{t.downloading(Math.round(done * MODEL_MB), MODEL_MB)}<progress value={done} /></label>;
  if (have !== false) return null;
  return <><p>{t.emptyModel(MODEL_MB)}</p><button className="fit" onClick={() => get.mutate()}><Download />{t.getModel}</button></>;
}
