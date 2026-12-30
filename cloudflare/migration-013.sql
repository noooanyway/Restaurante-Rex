-- No emails are generated for past decisions. Keep staff notes out of the outbox.
ALTER TABLE reservations ADD COLUMN mail_language TEXT NOT NULL DEFAULT 'pt' CHECK(mail_language IN ('pt','en'));
ALTER TABLE reservations ADD COLUMN customer_note TEXT CHECK(length(customer_note)<=500);
ALTER TABLE reservations ADD COLUMN suggested_time TEXT;
ALTER TABLE reservations ADD COLUMN notify_expiry INTEGER NOT NULL DEFAULT 0;
CREATE INDEX gmail_deadlines ON reservations(expires_at) WHERE status='pending' AND notify_expiry=1;
-- One single-use reply per outbound message. Never store the email link itself.
ALTER TABLE gmail_outbox ADD COLUMN reply_hash TEXT;
ALTER TABLE gmail_outbox ADD COLUMN reply_text TEXT;
ALTER TABLE gmail_outbox ADD COLUMN replied_at INTEGER;
ALTER TABLE gmail_outbox ADD COLUMN handled_by TEXT;
ALTER TABLE gmail_outbox ADD COLUMN sender TEXT;
CREATE UNIQUE INDEX gmail_link ON gmail_outbox(reply_hash) WHERE reply_hash IS NOT NULL;
CREATE INDEX gmail_unread ON gmail_outbox(reservation_id) WHERE replied_at IS NOT NULL AND handled_by IS NULL;
CREATE INDEX gmail_per_booking ON gmail_outbox(reservation_id,id DESC);

DROP TRIGGER gmail_created;
CREATE TRIGGER gmail_created AFTER INSERT ON reservations WHEN NEW.status='pending' BEGIN
 INSERT INTO gmail_outbox(reservation_id,event,payload)
 VALUES(NEW.id,'pending',json_object('id',NEW.id));
 INSERT INTO gmail_outbox(reservation_id,event,payload)
 SELECT NEW.id,'receipt',json_object('id',NEW.id,'date',NEW.date,'time',NEW.time,'people',NEW.people,
   'email',NEW.email,'status',NEW.status,'language',NEW.mail_language)
 WHERE coalesce(NEW.email,'')<>'';
END;

CREATE TRIGGER gmail_manual AFTER INSERT ON reservations
 WHEN NEW.status='approved' AND NEW.walk_in=0 AND coalesce(NEW.email,'')<>'' BEGIN
 INSERT INTO gmail_outbox(reservation_id,event,payload,sender)
 VALUES(NEW.id,'approved',json_object('id',NEW.id,'date',NEW.date,'time',NEW.time,'people',NEW.people,
   'email',NEW.email,'status',NEW.status,'language',NEW.mail_language),NEW.changed_by);
END;

DROP TRIGGER gmail_status;
CREATE TRIGGER gmail_status AFTER UPDATE OF status ON reservations
 WHEN OLD.status<>NEW.status AND NEW.status IN ('approved','rejected','cancelled') AND coalesce(NEW.email,'')<>'' BEGIN
 INSERT INTO gmail_outbox(reservation_id,event,payload,sender)
 VALUES(NEW.id,NEW.status,json_object('id',NEW.id,'date',NEW.date,'time',NEW.time,'people',NEW.people,
   'email',NEW.email,'status',NEW.status,'language',NEW.mail_language,'note',NEW.customer_note,'suggestion',NEW.suggested_time),NEW.changed_by);
END;

DROP TRIGGER gmail_changed;
CREATE TRIGGER gmail_changed AFTER UPDATE OF date,time,people,children,babies,chair,name,phone,email ON reservations
 WHEN NEW.status IN ('pending','approved') AND NEW.walk_in=0 AND OLD.status=NEW.status AND (
   OLD.date<>NEW.date OR OLD.time<>NEW.time OR OLD.people<>NEW.people OR OLD.children IS NOT NEW.children
   OR OLD.babies IS NOT NEW.babies OR OLD.chair IS NOT NEW.chair OR OLD.name IS NOT NEW.name
   OR OLD.phone IS NOT NEW.phone OR OLD.email IS NOT NEW.email)
 AND coalesce(NEW.email,'')<>'' BEGIN
 INSERT INTO gmail_outbox(reservation_id,event,payload,sender)
 VALUES(NEW.id,'changed',json_object('id',NEW.id,'date',NEW.date,'time',NEW.time,'people',NEW.people,
   'email',NEW.email,'status',NEW.status,'language',NEW.mail_language),NEW.changed_by);
END;

-- A corrected address must not leave a message queued for the old recipient.
CREATE TRIGGER gmail_correct_email AFTER UPDATE OF email ON reservations WHEN OLD.email IS NOT NEW.email BEGIN
 UPDATE gmail_outbox SET state='superseded' WHERE reservation_id=NEW.id AND event<>'pending' AND state='queued'
   AND json_extract(payload,'$.email') IS NOT NEW.email;
 UPDATE gmail_outbox SET reply_hash=NULL WHERE reservation_id=NEW.id AND reply_hash IS NOT NULL;
END;
