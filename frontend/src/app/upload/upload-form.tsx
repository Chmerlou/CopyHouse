"use client";

import { type ChangeEvent, type DragEvent, type MouseEvent, useEffect, useRef, useState } from "react";
import { uploadAccept, uploadFormat, validateUpload, type UploadedDocument } from "@/shared/upload-policy";
import { uploadDocument as defaultUploadDocument, uploadErrorMessages } from "./upload-client";
import styles from "./upload.module.css";


export type UploadDocument = (
  file: File,
  onProgress: (progress: number) => void,
) => Promise<UploadedDocument>;

type UploadStatus = "idle" | "uploading" | "success" | "error";
type UploadResults = Record<string, UploadedDocument>;
type UploadProgress = Record<string, number>;

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function formatFileSize(sizeBytes: number) {
  if (sizeBytes < 1024 * 1024) return `${Math.ceil(sizeBytes / 1024)} КБ`;
  return `${(sizeBytes / 1024 / 1024).toFixed(1)} МБ`;
}

export function UploadForm({
  uploadDocument = defaultUploadDocument,
  onComplete,
  multiFormat = false,
}: {
  multiFormat?: boolean;
  uploadDocument?: UploadDocument;
  onComplete?: (documents: UploadedDocument[]) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<UploadStatus>("idle");
  const [progressByFile, setProgressByFile] = useState<UploadProgress>({});
  const [resultsByFile, setResultsByFile] = useState<UploadResults>({});
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const restoreFocus = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const hasFile = files.length > 0;

  useEffect(() => {
    if (!restoreFocus.current || status === "uploading") return;
    restoreFocus.current = false;
    if (document.activeElement !== document.body) return;
    const next = hasFile ? uploadButton.current : picker.current;
    next?.focus();
  }, [hasFile, status]);

  const totalSize = files.reduce((sum, file) => sum + file.size, 0);
  const totalProgress = files.length
    ? Math.round(
        files.reduce(
          (sum, file) => sum + (progressByFile[fileKey(file)] ?? 0),
          0,
        ) / files.length,
      )
    : 0;

  function addFiles(nextFiles: File[], fromPicker = false) {
    if (status !== "idle") return;
    if (nextFiles.length !== 1) {
      setError(multiFormat ? "Для одного заказа можно загрузить только один файл." : "Для одного заказа можно загрузить только один PDF.");
      return;
    }
    const validationError = validateUpload(nextFiles[0], multiFormat);
    if (validationError) {
      setError(validationError);
      return;
    }
    restoreFocus.current = fromPicker && !hasFile;
    setFiles([nextFiles[0]]);
    setProgressByFile({});
    setResultsByFile({});
    setError(null);
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    addFiles(Array.from(input.files ?? []), document.activeElement === input);
    input.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  }

  function removeFile(key: string, event: MouseEvent<HTMLButtonElement>) {
    if (status === "uploading" || status === "success" || resultsByFile[key]) return;

    restoreFocus.current = document.activeElement === event.currentTarget;
    const nextFiles = files.filter((file) => fileKey(file) !== key);
    setFiles(nextFiles);
    setProgressByFile((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setError(null);

    if (!nextFiles.length || !Object.keys(resultsByFile).length) {
      setStatus("idle");
    } else if (nextFiles.every((file) => resultsByFile[fileKey(file)])) {
      setStatus("success");
    } else {
      setStatus("error");
    }
  }

  async function handleUpload(event: MouseEvent<HTMLButtonElement>) {
    if (!files.length || status === "uploading" || status === "success") return;

    restoreFocus.current = document.activeElement === event.currentTarget;
    setStatus("uploading");
    setError(null);
    const completed = { ...resultsByFile };
    let failure: string | null = null;

    for (const file of files) {
      const key = fileKey(file);
      if (completed[key]) continue;

      try {
        const uploaded = await uploadDocument(file, (fileProgress) => {
          setProgressByFile((current) => ({
            ...current,
            [key]: fileProgress,
          }));
        });
        completed[key] = uploaded;
        setResultsByFile({ ...completed });
        setProgressByFile((current) => ({ ...current, [key]: 100 }));
      } catch (reason) {
        const code = reason instanceof Error ? reason.message : "";
        failure = Object.hasOwn(uploadErrorMessages, code)
          ? uploadErrorMessages[code]
          : "Не удалось загрузить файл. Попробуйте ещё раз.";
        setProgressByFile((current) => ({ ...current, [key]: 0 }));
      }
    }

    if (failure) {
      setError(failure);
      setStatus("error");
    } else {
      onComplete?.(files.map((file) => completed[fileKey(file)]));
      setStatus("success");
    }
  }

  return (
    <section className={styles.workspace} aria-labelledby="upload-title">
      <div className={styles.heading}>
        <h1 id="upload-title">Загрузите <span>файл</span></h1>
        <p>{multiFormat ? "PDF и DOCX — до 50 МБ, JPEG и PNG — до 15 МБ. Один файл на заказ." : "Загрузите один PDF размером до 50 МБ. Количество страниц определится автоматически."}</p>
      </div>

      <p className={styles.srOnly} aria-live="polite">
        {files.length ? "Файл выбран" : "Файл не выбран"}
      </p>

      <div
        data-testid="pdf-dropzone"
        className={`${styles.dropzone} ${files.length ? styles.queue : ""} ${isDragging ? styles.dropzoneActive : ""}`}
        onDragEnter={() => status === "idle" && setIsDragging(true)}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setIsDragging(false);
          }
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
      >
        {!files.length ? (
          <>
            <span className={styles.documentIcon} aria-hidden="true">{multiFormat ? "ФАЙЛ" : "PDF"}</span>
            <div className={styles.emptyCopy}>
              <strong>Перетащите файл сюда</strong>
              <p>или выберите его на устройстве</p>
            </div>
            <label className={styles.fileButton}>
              Выбрать файл
              <input
                ref={picker}
                className={styles.fileInput}
                type="file"
                accept={multiFormat ? uploadAccept : "application/pdf,.pdf"}
                aria-label="Выбрать файл"
                onChange={handleFileInput}
              />
            </label>
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
          </>
        ) : (
          <>
            <div className={styles.queueHeader}>
              <div>
                <strong>Файл выбран</strong>
                <span>{formatFileSize(totalSize)}</span>
              </div>
              {status === "idle" ? (
                <label className={styles.addButton}>
                  Заменить файл
                  <input
                    className={styles.fileInput}
                    type="file"
                    accept={multiFormat ? uploadAccept : "application/pdf,.pdf"}
                    aria-label="Заменить файл"
                    onChange={handleFileInput}
                  />
                </label>
              ) : null}
            </div>

            <ul className={styles.fileList} aria-label="Выбранный файл">
              {files.map((file) => {
                const key = fileKey(file);
                const document = resultsByFile[key];
                const format = document?.sourceFormat ?? uploadFormat(file);
                const canRemove =
                  !document && (status === "idle" || status === "error");

                return (
                  <li className={styles.fileRow} key={key}>
                    <span className={styles.fileMark} aria-hidden="true">{format ?? "ФАЙЛ"}</span>
                    <div className={styles.fileDetails}>
                      <strong>{file.name}</strong>
                      <span>{formatFileSize(file.size)} · {format}</span>
                      {document ? <span>{document.pageCount} стр.</span> : null}
                      {format === "DOCX" && status !== "uploading" ? (
                        <span>{document ? "Число страниц определено." : "DOCX будет преобразован в PDF."}</span>
                      ) : null}
                    </div>
                    {document ? (
                      <span className={styles.fileStatus}>Загружен</span>
                    ) : canRemove ? (
                      <button
                        className={styles.removeButton}
                        type="button"
                        aria-label={`Удалить ${file.name}`}
                        onClick={(event) => removeFile(key, event)}
                      >
                        Удалить
                      </button>
                    ) : (
                      <span className={styles.fileStatus}>Готов к загрузке</span>
                    )}
                  </li>
                );
              })}
            </ul>

            {status === "uploading" ? (
              <div className={styles.progressBlock} aria-live="polite">
                <div><span>Загружаем файл</span><strong>{totalProgress}%</strong></div>
                {uploadFormat(files[0]) === "DOCX" ? (
                  <p>Документ преобразуется в PDF. Это займёт не больше 20 секунд.</p>
                ) : null}
                <progress max="100" value={totalProgress} aria-label="Прогресс загрузки" />
              </div>
            ) : null}

            {error ? <p className={styles.error} role="alert">{error}</p> : null}

            {status !== "success" ? (
              <div className={styles.queueFooter}>
                <p>Проверьте, что выбрали нужный файл.</p>
                <button
                  ref={uploadButton}
                  className={styles.primaryButton}
                  type="button"
                  disabled={status === "uploading"}
                  onClick={handleUpload}
                >
                  {status === "idle" ? "Загрузить файл" : null}
                  {status === "uploading" ? "Загружаем файл" : null}
                  {status === "error" ? "Повторить загрузку" : null}
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
