export default async function (ctx) {
const $argument = JSON.stringify(Object.fromEntries(Object.entries(ctx.env || {}).map(([key, value]) => [key, key === "pcdnHost" ? parseInt(value, 10) : value === "true" ? 1 : value === "false" ? 0 : /^-?\d+$/.test(value) ? Number(value) : value])));
const $persistentStore = {
	read: key => ctx.storage.get(key),
	write: (value, key) => {
		if (value === null) ctx.storage.delete(key);
		else ctx.storage.set(key, value);
		return true;
	},
};
let doneResult;
const $done = result => {
	doneResult = result;
	return result;
};
const $request = { url: ctx.request.url };
const SETTINGS_STORAGE_KEY = "BiliBiliEx.Settings";
function loadSettings() {
	const settings = {};
	if (typeof $argument === "string" && $argument) Object.assign(settings, JSON.parse($argument));
	const stored = $persistentStore.read(SETTINGS_STORAGE_KEY);
	if (stored) Object.assign(settings, JSON.parse(stored));
	return settings;
}

function enabled(settings, key) {
	return !(key in settings) || settings[key] === true || settings[key] === 1;
}

function emptyGrpc() {
	$done({
		response: {
			status: 200,
			headers: { "Content-Type": "application/grpc", "Content-Length": "5", "grpc-status": "0" },
			body: new Uint8Array(5),
		},
	});
}

function runViewEndRequest(settings) {
	if (!enabled(settings, "hideViewEndPage")) {
		$done({});
		return;
	}
	emptyGrpc();
}

function runLiveQualityRequest(settings) {
	if (!enabled(settings, "liveHighestQuality")) {
		$done({});
		return;
	}
	const raw = $request.url;
	const hashIndex = raw.indexOf("#");
	const head = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
	const tail = hashIndex >= 0 ? raw.slice(hashIndex) : "";
	const queryIndex = head.indexOf("?");
	if (queryIndex < 0) {
		$done({});
		return;
	}
	let changed = false;
	const params = head.slice(queryIndex + 1).split("&").map(param => {
		const eq = param.indexOf("=");
		const key = eq >= 0 ? param.slice(0, eq) : param;
		if (key !== "qn") return param;
		if (eq >= 0 && param.slice(eq + 1) === "30000") return param;
		changed = true;
		return "qn=30000";
	});
	if (!changed) {
		$done({});
		return;
	}
	$done({ url: head.slice(0, queryIndex + 1) + params.join("&") + tail });
}

function runSearchWordsRequest(settings, pathname) {
	if (!enabled(settings, "hideSearchDefaultWords")) {
		$done({});
		return;
	}
	if (pathname === "/bilibili.app.interface.v1.Search/DefaultWords") {
		emptyGrpc();
	} else {
		$done({
			response: {
				status: 200,
				headers: { "Content-Type": "application/json" },
				body: "{}",
			},
		});
	}
}

const MAP_LOCAL_BODIES = [
	["/bilibili.app.interface.v1.Teenagers/ModeStatus", new Uint8Array([0, 0, 0, 0, 19, 10, 17, 8, 2, 18, 9, 116, 101, 101, 110, 97, 103, 101, 114, 115, 32, 2, 42, 0])],
	["/bilibili.app.viewunite.v1.View/PlayPause", new Uint8Array(5)],
];
(function () {
	const pathname = new URL($request.url).pathname;
	for (const [path, body] of MAP_LOCAL_BODIES) {
		if (pathname === path) {
			$done({
				response: {
					status: 200,
					headers: { "Content-Type": "application/grpc", "Content-Length": String(body.length), "grpc-status": "0" },
					body,
				},
			});
			return;
		}
	}
	const settings = loadSettings();
	if (pathname === "/bilibili.app.viewunite.v1.View/ViewEndPage") {
		runViewEndRequest(settings);
	} else if (pathname === "/bilibili.app.interface.v1.Search/DefaultWords" || /^\/search_svr\/v\d+\/Search\/recommend_words$/.test(pathname)) {
		runSearchWordsRequest(settings, pathname);
	} else if (pathname === "/xlive/app-room/v2/index/getRoomPlayInfo") {
		runLiveQualityRequest(settings);
	} else {
		$done({});
	}
})();

if (!doneResult || !Object.keys(doneResult).length) return;
if (doneResult.response) return ctx.respond(doneResult.response);
return doneResult;
}
