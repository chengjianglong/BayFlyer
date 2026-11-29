#pragma once

#include "CoreMinimal.h"
#include "ArcadeFlightModel.generated.h"

/** Tunables for the arcade flight model. SI units (metres, seconds, degrees). */
USTRUCT(BlueprintType)
struct FArcadeFlightParams
{
	GENERATED_BODY()

	/** Speed at zero throttle (m/s). ~70 kt. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double MinThrottleSpeed = 36.0;
	/** Speed at full throttle in level flight (m/s). ~250 kt. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double MaxThrottleSpeed = 128.0;
	/** Below this the plane sinks and the nose drops (m/s). ~60 kt. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double StallSpeed = 31.0;
	/** Speed at which controls reach full authority (m/s). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double FullAuthoritySpeed = 55.0;

	/** How fast speed chases the throttle target (1/s). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double SpeedResponse = 0.35;
	/** Fraction of gravity applied along the flight path (dives speed up, climbs slow down). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double GravityAlongPath = 0.6;
	/** Throttle change per second while the throttle key is held. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double ThrottleRate = 0.5;

	UPROPERTY(EditAnywhere, BlueprintReadWrite) double PitchRateDeg = 55.0;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double RollRateDeg = 110.0;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double YawRateDeg = 20.0;

	/** Rate (1/s) at which wings return to level when there is no roll input. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite) double AutoLevelRate = 0.8;
};

/** Player stick/throttle input for one step, each axis in [-1, 1]. */
struct FArcadeFlightInput
{
	double Throttle = 0.0;
	double Pitch = 0.0; // + = nose up
	double Roll = 0.0;  // + = right wing down
	double Yaw = 0.0;   // + = nose right
};

struct FArcadeFlightState
{
	FQuat Orientation = FQuat::Identity;
	double Speed = 60.0;    // m/s along the nose
	double Throttle = 0.5;  // [0, 1]
};

/** Pure, world-independent arcade flight model (unit-testable). */
struct FLYBAY_API FArcadeFlightModel
{
	static constexpr double Gravity = 9.81;

	/**
	 * Advances State by Dt seconds. Up is the local "sky" direction (unit vector).
	 * Returns the velocity in m/s in the same frame as Orientation.
	 */
	static FVector Step(const FArcadeFlightParams& P, FArcadeFlightState& State,
		const FArcadeFlightInput& Input, const FVector& Up, double Dt);

	/** Bank angle in degrees (+ = right wing down). */
	static double BankDeg(const FQuat& Orientation, const FVector& Up);

	/** Flight path angle in degrees (+ = climbing). */
	static double PitchDeg(const FQuat& Orientation, const FVector& Up);
};
