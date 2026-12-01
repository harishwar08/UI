"use client";

import { Layers, Plus, Server } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { Card, EmptyState } from "../analytics/kit";
import { rise } from "../motion";
import { PageHeader } from "../shell/PageHeader";
import { Button, ButtonLink } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { NewConnectionDialog, type Connection } from "./NewConnectionDialog";

/** Connect: servers that call data is sent to. Empty until one is added; there is no backend yet. */
export function ConnectView() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [open, setOpen] = useState(false);
  const toast = useToast();

  return (
    <>
      <PageHeader title="Connect" actions={connections.length > 0 ? <Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>New connection</Button> : undefined} />
      {connections.length === 0 ? (
        <EmptyState
          icon={Layers}
          className="pt-[4.5rem]"
          title="Send your call data where you need it"
          text="Add the server your files should go to, then set up a job to send them on a schedule."
          actions={
            <>
              <ButtonLink href="/docs" variant="outline" size="lg">How it works</ButtonLink>
              <Button size="lg" onClick={() => setOpen(true)}>New connection</Button>
            </>
          }
        />
      ) : (
        <motion.ul initial="hidden" animate="show" className="space-y-3 px-6 pt-5">
          {connections.map((c, i) => (
            <motion.li key={c.id} variants={rise} custom={i}>
              <Card className="flex items-center gap-3 px-4 py-3.5">
                <span className="flex size-9 items-center justify-center rounded-xl bg-rf-brand-soft text-rf-brand"><Server className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.8438rem] font-medium">{c.name}</p>
                  <p className="text-[0.7813rem] text-rf-muted">SFTP · {c.username}@{c.host}:{c.port}{c.basePath.replace(/\/$/, "")}/{c.folder}</p>
                </div>
                <span className="rounded-full bg-rf-good-soft px-2.5 py-1 text-[0.7188rem] font-medium text-rf-good">Connected</span>
              </Card>
            </motion.li>
          ))}
        </motion.ul>
      )}
      <NewConnectionDialog
        open={open}
        onClose={() => setOpen(false)}
        onSave={(c) => {
          setConnections((all) => [c, ...all]);
          toast("Connection saved");
        }}
      />
    </>
  );
}
