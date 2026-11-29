#pragma once

#include "CoreMinimal.h"
#include "BayGeo.generated.h"

/** A named place to start a flight. Longitude/latitude in degrees, height in metres above MSL. */
USTRUCT(BlueprintType)
struct FBaySpawnPoint
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadWrite) FString Name;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double Longitude = 0.0;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double Latitude = 0.0;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double HeightMSL = 300.0;
	/** Compass heading in degrees: 0 = north, 90 = east. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double HeadingDeg = 0.0;
};

namespace BayGeo
{
	/** Georeference origin: roughly the centre of the northern Bay, near Alcatraz. */
	constexpr double OriginLongitude = -122.42;
	constexpr double OriginLatitude = 37.80;

	/** Cesium ion asset ID for Google Photorealistic 3D Tiles. */
	constexpr int64 GooglePhotorealisticAssetId = 2275207;

	/**
	 * Approximate EGM96 geoid height around the Bay (m). Cesium heights are ellipsoidal;
	 * MSL = ellipsoid - geoid, so MSL ~= ellipsoid + 32 m here.
	 */
	constexpr double GeoidUndulation = -32.0;

	inline double MslToEllipsoid(double Msl) { return Msl + GeoidUndulation; }
	inline double EllipsoidToMsl(double Ell) { return Ell - GeoidUndulation; }

	/** Built-in spawn points. Index 0 is the default. */
	FLYBAY_API const TArray<FBaySpawnPoint>& SpawnPoints();
}
