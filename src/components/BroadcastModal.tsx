"use client";

import { useState, useId, useEffect, useCallback } from "react";
import ChatIcon from "@/components/ChatIcon";
import "./broadcast-modal.css";

interface Recipient {
  phone: string;
  name?: string;
}

interface TemplateItem {
  name: string;
  language: string;
  status: string;
  category: string;
  body?: string;
}

interface BroadcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBroadcastComplete: () => void;
}

const LANGUAGE_OPTIONS = [
  { code: "en_US", label: "English (US) — en_US" },
  { code: "en", label: "English — en" },
  { code: "en_GB", label: "English (UK) — en_GB" },
  { code: "hi", label: "Hindi — hi" },
  { code: "es", label: "Spanish — es" },
  { code: "fr", label: "French — fr" },
  { code: "de", label: "German — de" },
  { code: "pt_BR", label: "Portuguese (BR) — pt_BR" },
  { code: "ar", label: "Arabic — ar" },
  { code: "id", label: "Indonesian — id" },
];

export default function BroadcastModal({
  isOpen,
  onClose,
  onBroadcastComplete,
}: BroadcastModalProps) {
  const fileInputId = useId();
  const dialogTitleId = useId();
  const templateSelectId = useId();
  const languageSelectId = useId();
  const customTemplateId = useId();
  const messageBodyId = useId();
  const recipientsId = useId();
  const [messageType, setMessageType] = useState<"template" | "text">("template");

  // Templates state
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [templatesSource, setTemplatesSource] = useState<"meta" | "fallback">("fallback");
  const [templatesNote, setTemplatesNote] = useState<string | null>(null);
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  const [selectedTemplate, setSelectedTemplate] = useState("hello_world");
  const [customTemplateName, setCustomTemplateName] = useState("");
  const [languageCode, setLanguageCode] = useState("en_US");
  const [textBody, setTextBody] = useState("");

  // Recipients state
  const [inputTab, setInputTab] = useState<"text" | "csv">("text");
  const [rawText, setRawText] = useState("");
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvRecipients, setCsvRecipients] = useState<Recipient[]>([]);

  // Delivery & status state
  const [replyMode, setReplyMode] = useState<"agent" | "human">("agent");
  const [isSending, setIsSending] = useState(false);
  const [results, setResults] = useState<{
    sent: number;
    failed: number;
    total: number;
    items: Array<{ phone: string; name?: string; status: string; error?: string }>;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const res = await fetch("/api/templates");
      if (!res.ok) throw new Error("Template request failed");
      const data = await res.json();
      if (Array.isArray(data.templates) && data.templates.length > 0) {
        setTemplates(data.templates);
        setTemplatesSource(data.source === "meta" ? "meta" : "fallback");
        setTemplatesNote(data.note || null);

        // Auto-select first approved template if current selection isn't in list
        const firstApproved =
          data.templates.find((t: TemplateItem) => t.status === "APPROVED") ||
          data.templates[0];
        if (firstApproved) {
          setSelectedTemplate(firstApproved.name);
          setLanguageCode(firstApproved.language || "en_US");
        }
      }
    } catch {
      setTemplatesSource("fallback");
      setTemplatesNote("Templates could not be refreshed. You can enter a template name manually.");
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchTemplates();
    }
  }, [isOpen, fetchTemplates]);

  if (!isOpen) return null;

  const isCustomTemplate = selectedTemplate === "__custom__";
  const effectiveTemplateName = isCustomTemplate
    ? customTemplateName.trim()
    : selectedTemplate;

  const activeTemplateObj = templates.find((t) => t.name === selectedTemplate);

  function handleTemplateChange(value: string) {
    setSelectedTemplate(value);
    if (value !== "__custom__") {
      const found = templates.find((t) => t.name === value);
      if (found?.language) {
        setLanguageCode(found.language);
      }
    }
  }

  function parseTextRecipients(text: string): Recipient[] {
    const lines = text.split("\n");
    const list: Recipient[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed.includes(",")) {
        const parts = trimmed.split(",").map((p) => p.trim());
        const part1Digits = parts[0].replace(/[^0-9]/g, "");
        const part2Digits = parts[1].replace(/[^0-9]/g, "");

        if (part1Digits.length >= 8) {
          list.push({ phone: parts[0], name: parts[1] || undefined });
        } else if (part2Digits.length >= 8) {
          list.push({ phone: parts[1], name: parts[0] || undefined });
        }
      } else {
        const digits = trimmed.replace(/[^0-9]/g, "");
        if (digits.length >= 8) {
          list.push({ phone: trimmed });
        }
      }
    }
    return list;
  }

  function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFileName(file.name);
    setErrorMsg(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length === 0) {
          setErrorMsg("The selected CSV file is empty.");
          return;
        }

        const firstLine = lines[0];
        const delimiter = firstLine.includes(",")
          ? ","
          : firstLine.includes(";")
          ? ";"
          : "\t";

        const headers = firstLine
          .split(delimiter)
          .map((h) => h.trim().toLowerCase().replace(/["']/g, ""));
        let phoneIdx = headers.findIndex(
          (h) =>
            h.includes("phone") ||
            h.includes("mobile") ||
            h.includes("number") ||
            h.includes("whatsapp") ||
            h.includes("tel")
        );
        let nameIdx = headers.findIndex(
          (h) =>
            h.includes("name") ||
            h.includes("contact") ||
            h.includes("customer")
        );

        let dataRows = lines;
        if (phoneIdx !== -1) {
          dataRows = lines.slice(1);
        } else {
          phoneIdx = 0;
          nameIdx = 1;
        }

        const parsed: Recipient[] = [];
        for (const row of dataRows) {
          const cols = row
            .split(delimiter)
            .map((c) => c.trim().replace(/^["']|["']$/g, ""));
          const phoneRaw = cols[phoneIdx];
          const nameRaw = nameIdx !== -1 && cols[nameIdx] ? cols[nameIdx] : undefined;

          if (phoneRaw) {
            const digits = phoneRaw.replace(/[^0-9]/g, "");
            if (digits.length >= 8) {
              parsed.push({ phone: phoneRaw, name: nameRaw });
            }
          }
        }

        setCsvRecipients(parsed);
      } catch {
        setErrorMsg("Failed to read CSV file. Please check format.");
      }
    };
    reader.readAsText(file);
  }

  const activeRecipients =
    inputTab === "text" ? parseTextRecipients(rawText) : csvRecipients;

  async function handleSendBroadcast() {
    setErrorMsg(null);

    if (activeRecipients.length === 0) {
      setErrorMsg("Please add at least one valid recipient phone number.");
      return;
    }

    if (messageType === "template" && !effectiveTemplateName) {
      setErrorMsg("Please select or enter a WhatsApp template name.");
      return;
    }

    if (messageType === "text" && !textBody.trim()) {
      setErrorMsg("Please enter the message body.");
      return;
    }

    setIsSending(true);
    setResults(null);

    try {
      const res = await fetch("/api/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipients: activeRecipients,
          type: messageType,
          templateName: effectiveTemplateName,
          templateBody: activeTemplateObj?.body || "",
          languageCode: languageCode.trim(),
          textBody: textBody.trim(),
          mode: replyMode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Broadcast request failed");
      }

      setResults({
        sent: data.sent,
        failed: data.failed,
        total: data.total,
        items: data.results || [],
      });

      onBroadcastComplete();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error sending broadcast";
      setErrorMsg(msg);
    } finally {
      setIsSending(false);
    }
  }

  function handleReset() {
    setResults(null);
    setErrorMsg(null);
    setRawText("");
    setCsvRecipients([]);
    setCsvFileName(null);
  }

  const canSend =
    activeRecipients.length > 0 &&
    (messageType === "template" ? Boolean(effectiveTemplateName) : Boolean(textBody.trim()));

  const readiness = activeRecipients.length === 0
    ? "Add recipients to continue"
    : messageType === "template" && !effectiveTemplateName
      ? "Choose a template to continue"
      : messageType === "text" && !textBody.trim()
        ? "Write your message to continue"
        : activeRecipients.length === 1
          ? "1 contact ready"
          : activeRecipients.length + " contacts ready";

  return (
    <div className="broadcast-backdrop">
      <section
        className="broadcast-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={dialogTitleId}
      >
        <header className="broadcast-header">
          <span className="broadcast-header-icon" aria-hidden="true">
            <ChatIcon name="broadcast" size={21} />
          </span>
          <div className="broadcast-header-copy">
            <h2 id={dialogTitleId}>New broadcast</h2>
            <p>Choose a message, add contacts, and decide who handles replies.</p>
          </div>
          <button
            type="button"
            className="broadcast-icon-button"
            onClick={onClose}
            aria-label="Close broadcast"
          >
            <ChatIcon name="close" size={20} />
          </button>
        </header>

        <div className="broadcast-scroll">
          {results ? (
            <div className="broadcast-results">
              <div className="broadcast-result-summary">
                <span className="broadcast-result-symbol" aria-hidden="true">✓</span>
                <div>
                  <h3>Broadcast finished</h3>
                  <p>
                    Sent to <strong>{results.sent}</strong> of {results.total} contacts
                    {results.failed > 0 && <span className="broadcast-failed"> · {results.failed} failed</span>}
                  </p>
                </div>
              </div>
              <div className="broadcast-result-list" aria-label="Delivery results">
                {results.items.map((item, index) => (
                  <div className="broadcast-result-row" key={item.phone + index}>
                    <div>
                      <strong>{item.name || item.phone}</strong>
                      {item.name && <span>{item.phone}</span>}
                    </div>
                    <span
                      className={"broadcast-result-status " + (item.status === "sent" ? "sent" : "failed")}
                      title={item.error}
                    >
                      {item.status === "sent" ? "Sent" : item.error || "Failed"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <section className="broadcast-section" aria-labelledby="broadcast-message-heading">
                <div className="broadcast-section-heading">
                  <span className="broadcast-step-number">1</span>
                  <div>
                    <h3 id="broadcast-message-heading">Message</h3>
                    <p>What would you like to send?</p>
                  </div>
                </div>

                <div className="broadcast-choice-grid" role="group" aria-label="Message type">
                  <button
                    type="button"
                    className={"broadcast-choice" + (messageType === "template" ? " is-selected" : "")}
                    aria-pressed={messageType === "template"}
                    onClick={() => setMessageType("template")}
                  >
                    <span className="broadcast-choice-radio" aria-hidden="true" />
                    <span>
                      <strong>WhatsApp template</strong>
                      <small>Start a conversation with an approved template</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={"broadcast-choice" + (messageType === "text" ? " is-selected" : "")}
                    aria-pressed={messageType === "text"}
                    onClick={() => setMessageType("text")}
                  >
                    <span className="broadcast-choice-radio" aria-hidden="true" />
                    <span>
                      <strong>Text message</strong>
                      <small>Reply within an active 24-hour conversation</small>
                    </span>
                  </button>
                </div>

                {messageType === "template" ? (
                  <div className="broadcast-message-fields">
                    <div className="broadcast-field-grid">
                      <div className="broadcast-field broadcast-template-field">
                        <div className="broadcast-label-row">
                          <label htmlFor={templateSelectId}>Template</label>
                          <button
                            type="button"
                            className="broadcast-link-button"
                            onClick={fetchTemplates}
                            disabled={loadingTemplates}
                          >
                            <ChatIcon name="refresh" size={15} />
                            {loadingTemplates ? "Refreshing…" : "Refresh"}
                          </button>
                        </div>
                        <select
                          id={templateSelectId}
                          value={selectedTemplate}
                          onChange={(event) => handleTemplateChange(event.target.value)}
                        >
                          {selectedTemplate !== "__custom__" &&
                            !templates.some((template) => template.name === selectedTemplate) && (
                              <option value={selectedTemplate}>{selectedTemplate}</option>
                            )}
                          {templates.map((template) => (
                            <option key={template.name + "-" + template.language} value={template.name}>
                              {template.name} ({template.language}) · {template.status}
                            </option>
                          ))}
                          <option value="__custom__">Enter a template name…</option>
                        </select>
                      </div>
                      <div className="broadcast-field">
                        <label htmlFor={languageSelectId}>Language</label>
                        <select
                          id={languageSelectId}
                          value={languageCode}
                          onChange={(event) => setLanguageCode(event.target.value)}
                        >
                          {LANGUAGE_OPTIONS.map((language) => (
                            <option key={language.code} value={language.code}>
                              {language.label}
                            </option>
                          ))}
                          {!LANGUAGE_OPTIONS.some((language) => language.code === languageCode) && (
                            <option value={languageCode}>{languageCode}</option>
                          )}
                        </select>
                      </div>
                    </div>

                    {isCustomTemplate && (
                      <div className="broadcast-field">
                        <label htmlFor={customTemplateId}>Template name</label>
                        <input
                          id={customTemplateId}
                          type="text"
                          value={customTemplateName}
                          onChange={(event) => setCustomTemplateName(event.target.value)}
                          placeholder="e.g. appointment_reminder"
                        />
                      </div>
                    )}

                    {activeTemplateObj?.body && (
                      <div className="broadcast-preview">
                        <div className="broadcast-preview-heading">
                          <strong>Message preview</strong>
                          <span>{activeTemplateObj.category}</span>
                        </div>
                        <p>{activeTemplateObj.body}</p>
                      </div>
                    )}
                    {templatesSource === "fallback" && templatesNote && (
                      <p className="broadcast-note" role="status">{templatesNote}</p>
                    )}
                  </div>
                ) : (
                  <div className="broadcast-field broadcast-text-field">
                    <label htmlFor={messageBodyId}>Message text</label>
                    <textarea
                      id={messageBodyId}
                      rows={4}
                      value={textBody}
                      onChange={(event) => setTextBody(event.target.value)}
                      placeholder="Write your message here…"
                    />
                    <p className="broadcast-field-help">
                      Text messages can be sent only to people who messaged you in the last 24 hours.
                    </p>
                  </div>
                )}
              </section>

              <section className="broadcast-section" aria-labelledby="broadcast-recipients-heading">
                <div className="broadcast-section-heading">
                  <span className="broadcast-step-number">2</span>
                  <div>
                    <h3 id="broadcast-recipients-heading">Recipients</h3>
                    <p>Add the people who should receive this message.</p>
                  </div>
                  <span className="broadcast-count">{activeRecipients.length} detected</span>
                </div>

                <div className="broadcast-tabs" role="group" aria-label="Recipient input method">
                  <button type="button" aria-pressed={inputTab === "text"}
                    className={inputTab === "text" ? "is-selected" : ""}
                    onClick={() => setInputTab("text")}>Paste numbers</button>
                  <button type="button" aria-pressed={inputTab === "csv"}
                    className={inputTab === "csv" ? "is-selected" : ""}
                    onClick={() => setInputTab("csv")}>Upload CSV</button>
                </div>

                {inputTab === "text" ? (
                  <div className="broadcast-field">
                    <label htmlFor={recipientsId}>Phone numbers</label>
                    <textarea
                      id={recipientsId}
                      rows={4}
                      value={rawText}
                      onChange={(event) => setRawText(event.target.value)}
                      placeholder="+919876543210, Rahul Sharma"
                    />
                    <p className="broadcast-field-help">
                      One contact per line. Use country code, then optionally add a name after a comma.
                    </p>
                  </div>
                ) : (
                  <div className="broadcast-upload">
                    <input
                      type="file"
                      accept=".csv,.txt"
                      id={fileInputId}
                      onChange={handleCsvUpload}
                      className="broadcast-file-input"
                    />
                    <label htmlFor={fileInputId}>
                      <span className="broadcast-upload-icon" aria-hidden="true">↑</span>
                      <strong>{csvFileName || "Choose a CSV file"}</strong>
                      <span>Include a phone or mobile column, plus an optional name column.</span>
                    </label>
                  </div>
                )}
              </section>

              <section className="broadcast-section" aria-labelledby="broadcast-replies-heading">
                <div className="broadcast-section-heading">
                  <span className="broadcast-step-number">3</span>
                  <div>
                    <h3 id="broadcast-replies-heading">Replies</h3>
                    <p>Who should handle incoming responses?</p>
                  </div>
                </div>
                <div className="broadcast-choice-grid" role="group" aria-label="Reply mode">
                  <button
                    type="button"
                    className={"broadcast-choice" + (replyMode === "agent" ? " is-selected" : "")}
                    aria-pressed={replyMode === "agent"}
                    onClick={() => setReplyMode("agent")}
                  >
                    <span className="broadcast-choice-icon" aria-hidden="true">
                      <ChatIcon name="robot" size={19} />
                    </span>
                    <span>
                      <strong>AI agent</strong>
                      <small>Replies automatically</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={"broadcast-choice" + (replyMode === "human" ? " is-selected" : "")}
                    aria-pressed={replyMode === "human"}
                    onClick={() => setReplyMode("human")}
                  >
                    <span className="broadcast-choice-icon" aria-hidden="true">
                      <ChatIcon name="person" size={19} />
                    </span>
                    <span>
                      <strong>Human</strong>
                      <small>Reply manually from Chats</small>
                    </span>
                  </button>
                </div>
              </section>
            </>
          )}
        </div>

        <footer className="broadcast-footer">
          {results ? (
            <div className="broadcast-footer-actions">
              <button type="button" className="broadcast-secondary-button" onClick={handleReset}>
                Send another
              </button>
              <button type="button" className="broadcast-primary-button" onClick={onClose}>
                Done · View chats
              </button>
            </div>
          ) : (
            <>
              {errorMsg && <p className="broadcast-error" role="alert">{errorMsg}</p>}
              <div className="broadcast-footer-main">
                <div className="broadcast-readiness" aria-live="polite">
                  <span className={"broadcast-readiness-dot" + (canSend ? " ready" : "")} />
                  <span>{readiness}</span>
                </div>
                <div className="broadcast-footer-actions">
                  <button type="button" className="broadcast-secondary-button" onClick={onClose}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="broadcast-primary-button"
                    onClick={handleSendBroadcast}
                    disabled={isSending || !canSend}
                  >
                    <ChatIcon name="send" size={17} />
                    {isSending ? "Sending…" : "Send broadcast"}
                  </button>
                </div>
              </div>
            </>
          )}
        </footer>
      </section>
    </div>
  );
}
