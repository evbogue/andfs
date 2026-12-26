# AndFS v1 compatibility

1. **Restore the check baseline first.** The [November 4 hosted check](https://github.com/evbogue/andfs/actions/runs/41916030578) failed during frozen typechecking on an integrity mismatch for `https://cdn.jsdelivr.net/npm/idb@8/+esm`, before tests ran. Inspect the resolved dependency bytes and import chain, then use a reviewed exact version or vendored source while preserving direct browser imports. Do not simply delete the lockfile or accept a new hash without review. Record the result against the failing run.
   - [ ] Run `deno task check` with Deno 2.7.13 and a fresh dependency cache; confirm checking leaves tracked files unchanged and record the resulting hosted run.
2. **Complete one bounded v1 compatibility slice.** Compare the v1 manifest and reference format against independent golden fixtures. Include empty, short UTF-8, exact-chunk and multi-chunk inputs. Inspect the actual consumers before choosing new field names or changing exports.
   - [ ] Record each consumer's exact upstream/source revision and fixture provenance; compare manifest bytes, manifest/chunk hashes and reconstructed bytes.
   - [ ] Record missing and corrupt content separately. Correct the identical-bytes repair test before citing it as corruption coverage.
3. **Hand off deliberately.** Reuse the fixtures in Wiredove and record the exact command or assertion and its result. Existing application-level media tests may supply evidence, but do not automatically close upstream tickets. Adopt upstream changes through reviewed pins rather than editing vendored copies.

**Ownership:** AndFS owns byte identity, verification and core storage/source contracts. Wiredove owns upload authorization, signed message integration, and media presentation. evbogue.com owns its retained data and gateway. Track failures at the layer that causes them.
