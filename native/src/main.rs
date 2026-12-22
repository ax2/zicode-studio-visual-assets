//! Standalone library host. No desktop commands, model access or user-supplied paths.
#![allow(dead_code)]
mod catalog;
mod collections;
mod duplicates;
mod name_search;
mod semantic_search;
mod tags;

use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::{self, BufRead};

// Desktop-only extensions have no tables or provenance in the sandbox.
#[cfg(windows)]
mod empty_extension {
    use super::*;
    pub type Provenance = Value;
    pub const SCHEMA: &str = "";
    pub const ARCHIVED_SCHEMA: &str = "";
    pub fn schema_present(_: &Connection) -> rusqlite::Result<bool> {
        Ok(false)
    }
    pub fn fill_page(_: &Connection, _: &mut catalog::Page) -> rusqlite::Result<()> {
        Ok(())
    }
}
#[cfg(windows)]
use empty_extension as reference_catalog;
#[cfg(windows)]
use empty_extension as creation_archive;
#[cfg(windows)]
use empty_extension as characters;
#[cfg(windows)]
use empty_extension as novel_drafts;
#[cfg(windows)]
use empty_extension as novel_model_archive;
#[cfg(windows)]
use empty_extension as generation_recipes;
#[cfg(windows)]
use empty_extension as generation_attempts;
#[cfg(windows)]
use empty_extension as generation_outputs;

#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Request {
    List {
        after: i64,
        query: Option<String>,
        tag: Option<String>,
        collection_id: Option<String>,
        duplicates_only: Option<bool>,
    },
    AddPreview {
        name: String,
        base64: String,
        seed: Option<u8>,
    },
    Preview {
        library_id: String,
        asset_id: i64,
        revision: u8,
    },
    ReadPreview {
        handle: String,
    },
    SetTags {
        library_id: String,
        asset_id: i64,
        previous: Vec<String>,
        tags: Vec<String>,
    },
    SetPreviewLabels {
        library_id: String,
        asset_id: i64,
        digest: String,
        previous: Vec<String>,
        labels: Vec<String>,
    },
    ChangeCollections {
        library_id: String,
        edit: collections::Edit,
    },
    SearchConcepts {
        library_id: String,
        query: String,
        concepts: Vec<String>,
    },
}

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
fn operate(db: &mut Connection, req: Request) -> Result<Value> {
    let library: String = db.query_row("SELECT id FROM library", [], |r| r.get(0))?;
    let check = |id: &str| -> Result<()> {
        if id == library {
            Ok(())
        } else {
            Err("visual_assets_library_changed".into())
        }
    };
    Ok(match req {
        Request::List {
            after,
            query,
            tag,
            collection_id,
            duplicates_only,
        } => {
            let page = catalog::listing(
                db,
                after,
                &query.unwrap_or_default(),
                &tag.unwrap_or_default(),
                collection_id.as_deref(),
                duplicates_only.unwrap_or(false),
            )?;
            json!({"libraryId":library,"collections":collections::list(db)?,"page":page})
        }
        Request::AddPreview { name, base64, seed } => {
            if name.trim().is_empty()
                || name.chars().count() > 160
                || name
                    .chars()
                    .any(|c| c.is_control() || matches!(c, '/' | '\\'))
                || base64.len() > 700_000
            {
                return Err("invalid_preview".into());
            }
            let bytes = STANDARD.decode(&base64)?;
            if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.len() > 512 * 1024 {
                return Err("invalid_preview".into());
            }
            let digest = format!("{:x}", Sha256::digest(&bytes));
            let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
            if let Some(key) = seed {
                if tx.execute("INSERT OR IGNORE INTO demo_seed VALUES(?1)", [key])? == 0 {
                    return Ok(Value::Null);
                }
            }
            tx.execute(
                "INSERT OR IGNORE INTO blob VALUES(?1,?2)",
                params![digest, bytes.len()],
            )?;
            tx.execute(
                "INSERT OR IGNORE INTO demo_preview VALUES(?1,?2)",
                params![digest, bytes],
            )?;
            tx.execute("INSERT INTO asset(name) VALUES(?1)", [&name])?;
            let id = tx.last_insert_rowid();
            name_search::index_asset(&tx, id, &name)?;
            tx.execute("INSERT INTO revision VALUES(?1,1,?2)", params![id, digest])?;
            tx.commit()?;
            json!({"assetId":id})
        }
        Request::Preview {
            library_id,
            asset_id,
            revision,
        } => {
            check(&library_id)?;
            let digest: String = db.query_row(
                "SELECT digest FROM revision WHERE asset=?1 AND version=?2",
                params![asset_id, revision],
                |r| r.get(0),
            )?;
            json!({"handle":digest})
        }
        Request::ReadPreview { handle } => {
            let bytes: Vec<u8> = db.query_row(
                "SELECT data FROM demo_preview WHERE digest=?1",
                [handle],
                |r| r.get(0),
            )?;
            json!({"mimeType":"image/png","base64":STANDARD.encode(bytes)})
        }
        Request::SetTags {
            library_id,
            asset_id,
            previous,
            tags,
        } => {
            check(&library_id)?;
            let tx = db.transaction()?;
            let saved = tags::replace(&tx, asset_id, &previous, &tags)?;
            tx.commit()?;
            json!({"tags":saved})
        }
        Request::SetPreviewLabels {
            library_id,
            asset_id,
            digest,
            previous,
            labels,
        } => {
            check(&library_id)?;
            let tx = db.transaction()?;
            tags::local_preview::replace(&tx, asset_id, &digest, previous, labels)?;
            tx.commit()?;
            json!({})
        }
        Request::ChangeCollections { library_id, edit } => {
            check(&library_id)?;
            let tx = db.transaction()?;
            let id = collections::apply(&tx, edit)?;
            tx.commit()?;
            json!({"id":id})
        }
        Request::SearchConcepts {
            library_id,
            query,
            concepts,
        } => {
            check(&library_id)?;
            json!({"matches":semantic_search::ranked(db,&query,&concepts)?})
        }
    })
}

fn main() -> Result<()> {
    let root = std::env::var_os("STUDIO_VISUAL_ASSETS_DEV_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| ".cache/dev".into())
        .join("visual-assets-sandbox");
    std::fs::create_dir_all(&root)?;
    let mut db = catalog::open(&root)?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS demo_seed(id INTEGER PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS demo_preview(digest TEXT PRIMARY KEY,data BLOB NOT NULL);",
    )?;
    for line in io::stdin().lock().lines() {
        let input = line?;
        let result = serde_json::from_str(&input)
            .map_err(|_| "invalid_request".into())
            .and_then(|cmd| operate(&mut db, cmd));
        println!(
            "{}",
            match result {
                Ok(data) => json!({"data":data}),
                Err(err) => json!({"error":err.to_string()}),
            }
        );
    }
    Ok(())
}
