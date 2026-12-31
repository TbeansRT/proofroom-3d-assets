$ErrorActionPreference='Stop'
$base=Join-Path $PSScriptRoot '../../motion8-checks/engines'
$e=(Resolve-Path -LiteralPath $base).Path
$out=[System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../mech-native'))
$js=Join-Path $out 'rapierjs'
$env:CARGO_HOME=Join-Path $e 'cargo'
$env:CARGO_TARGET_DIR=Join-Path $out 'target'
$sys=Join-Path $e 'rust-std-1.100.0-wasm32-unknown-unknown/rust-std-wasm32-unknown-unknown'
# Keep local account and checkout paths out of the browser's Rust panic strings.
$env:CARGO_ENCODED_RUSTFLAGS=@("--sysroot=$sys","--remap-path-prefix=$out=/mechanics","--remap-path-prefix=$env:CARGO_HOME=/cargo") -join [char]31
if(!(Test-Path -LiteralPath $js)){
 [void][IO.Directory]::CreateDirectory("$js/builds")
 Copy-Item -LiteralPath "$e/rapierjs/src" -Destination $js -Recurse
 Copy-Item -LiteralPath "$e/rapierjs/builds/rapier3d" -Destination "$js/builds" -Recurse
 Copy-Item -LiteralPath "$e/rapierjs/Cargo.lock" -Destination $js
 $reg=(Get-ChildItem -LiteralPath "$e/cargo/registry/src" -Directory|Select-Object -First 1).FullName
 foreach($lib in 'parry3d-0.21.1','rapier3d-0.26.1'){Copy-Item -LiteralPath "$reg/$lib" -Destination $out -Recurse}
 [IO.File]::WriteAllText("$js/Cargo.toml",[IO.File]::ReadAllText("$e/rapierjs/Cargo.toml").Replace('builds/*','builds/rapier3d'))
 $p="$js/builds/rapier3d/Cargo.toml"
 [IO.File]::WriteAllText($p,[IO.File]::ReadAllText($p).Replace('"debug-render",','"debug-render", "enhanced-determinism",'))
}
$parry=Join-Path $out 'parry3d-0.21.1'
$patch=Join-Path $PSScriptRoot 'convex.patch'
if(!(Test-Path -LiteralPath "$parry/src/query/contact_manifolds/polyhedral_sat.rs")){
 git -c core.autocrlf=false -C $parry apply $patch
 if($LASTEXITCODE){throw 'contact patch failed'}
}
git -c core.autocrlf=false -C $parry apply --check -R $patch
if($LASTEXITCODE){throw 'contact patch drift'}
$hull=Join-Path $PSScriptRoot 'hull.patch'
if(!(Select-String -Path "$parry/src/shape/convex_polyhedron.rs" -SimpleMatch 'A cross product scales with area')){
 git -c core.autocrlf=false -C $parry apply $hull
 if($LASTEXITCODE){throw 'convex construction patch failed'}
}
git -c core.autocrlf=false -C $parry apply --check -R $hull
if($LASTEXITCODE){throw 'convex construction patch drift'}
$ray=Join-Path $PSScriptRoot 'ray.patch'
if(!(Select-String -Path "$parry/src/query/ray/ray_support_map.rs" -SimpleMatch 'Clip the local ray parameter')){
 git -c core.autocrlf=false -C $parry apply $ray
 if($LASTEXITCODE){throw 'ray patch failed'}
}
git -c core.autocrlf=false -C $parry apply --check -R $ray
if($LASTEXITCODE){throw 'ray patch drift'}
& node (Join-Path $PSScriptRoot 'observe.cjs')
if($LASTEXITCODE){throw 'work meter patch failed'}
$surface=Join-Path $PSScriptRoot 'surface.patch'
if(!(Select-String -Path "$out/rapier3d-0.26.1/src/geometry/contact_pair.rs" -SimpleMatch 'witness_frame')){
 git -c core.autocrlf=false -C $out apply $surface
 if($LASTEXITCODE){throw 'surface contact patch failed'}
}
git -c core.autocrlf=false -C $out apply --check -R $surface
if($LASTEXITCODE){throw 'surface contact patch drift'}
$ErrorActionPreference='Continue'
cargo +stable-x86_64-pc-windows-gnu build --locked --offline --release --target wasm32-unknown-unknown --manifest-path "$js/Cargo.toml" > "$out/compile.log" 2>&1
$ErrorActionPreference='Stop'
if($LASTEXITCODE){Get-Content "$out/compile.log" -Tail 20;throw 'cargo build failed'}
& "$e/tools/bin/wasm-bindgen.exe" --target web --out-dir "$out/raw" "$out/target/wasm32-unknown-unknown/release/rapier_wasm3d.wasm"
if($LASTEXITCODE){throw 'bindgen failed'}
Get-Item "$out/raw/rapier_wasm3d_bg.wasm" |Select-Object Name,Length
