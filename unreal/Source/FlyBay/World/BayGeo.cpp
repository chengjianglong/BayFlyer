#include "World/BayGeo.h"

const TArray<FBaySpawnPoint>& BayGeo::SpawnPoints()
{
	static const TArray<FBaySpawnPoint> Points = {
		// West of the Golden Gate, heading east under/over the bridge toward the city.
		{ TEXT("Golden Gate"),    -122.5050, 37.8130, 250.0, 75.0 },
		{ TEXT("Alcatraz"),       -122.4400, 37.8150, 200.0, 120.0 },
		{ TEXT("Bay Bridge"),     -122.3600, 37.7980, 300.0, 230.0 },
		{ TEXT("SFO Approach"),   -122.3300, 37.5800, 450.0, 300.0 },
		{ TEXT("Oakland"),        -122.2600, 37.8000, 400.0, 270.0 },
		{ TEXT("Downtown SF"),    -122.3950, 37.7700, 350.0, 20.0 },
	};
	return Points;
}
