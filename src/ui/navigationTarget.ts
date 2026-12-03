export function navigationTarget<T>(candidates: T[], recent: T | null, last: T | undefined): T | undefined {
	if (recent && candidates.includes(recent)) return recent;
	return candidates.find(candidate => candidate === last) || candidates[0];
}
