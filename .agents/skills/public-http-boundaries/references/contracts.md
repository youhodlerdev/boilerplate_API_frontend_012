# Public wire contracts

## Contract ownership

- Keep published schemas and types independent of server application imports, host APIs, and server-only framework dependencies, because clients must consume the contract without loading its implementation.
- Define the public shape independently of internal records; reusing an internal object shape makes future internal fields candidates for accidental publication.
- Choose unknown-key behavior explicitly at public ingress and egress. Rejection or stripping can protect a closed output contract; permissive validation alone does not prevent internal fields from surviving serialization.
- Use the typescript skill's public-data rules for mutually exclusive states.
- Distinguish absence, null, empty, and zero where their domain meanings differ; replacing missing data with a convenient value changes the public state.
- Constrain identifiers, collection sizes, and numeric ranges by domain semantics, because structural shape alone accepts values the operation cannot handle.
- Apply the typescript skill's numeric-representation rules to the wire contract; specify precision, range, and serialization explicitly. Keep schema, decimal, and transformer libraries as implementation choices.
- Publish public errors as a closed code set with explicit permitted fields. Adding a code also changes its message policy, transport mapping, and consumer tests in the same change, because independently updated projections drift.

## Wire evidence

- Test the actual encoded response through the production serializer and client decoder, including precision boundaries and transformed values; schema acceptance before serialization does not prove wire compatibility.
- Inject extra internal fields into data and error fixtures and inspect the final wire shape; a permissive type assertion or validator can leave those fields intact.
- Check error projections against the declared closed code set, including intentional many-to-one mappings, because a new variant can otherwise inherit an accidental fallback.
- Compare published types with the served input, output, subscription event, and error shapes; reject vacuous equality proofs involving `any`, since unresolved imports can make incompatible surfaces appear equal.
