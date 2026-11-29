#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "Aircraft/ArcadeFlightModel.h"
#include "ArcadeFlightComponent.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnFlightCrashed, const FHitResult&, Hit);

/** Moves its owner with FArcadeFlightModel, sweeping against the photogrammetry for crashes. */
UCLASS(ClassGroup = (FlyBay), meta = (BlueprintSpawnableComponent))
class FLYBAY_API UArcadeFlightComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UArcadeFlightComponent();

	virtual void BeginPlay() override;
	virtual void TickComponent(float DeltaTime, ELevelTick TickType,
		FActorComponentTickFunction* ThisTickFunction) override;

	/** Inputs accumulate during the frame and are consumed on tick. Values are clamped to [-1, 1]. */
	void AddThrottleInput(double V) { PendingInput.Throttle += V; }
	void AddPitchInput(double V) { PendingInput.Pitch += V; }
	void AddRollInput(double V) { PendingInput.Roll += V; }
	void AddYawInput(double V) { PendingInput.Yaw += V; }

	/** Places the aircraft and resets speed/throttle. */
	void ResetFlight(const FTransform& Transform, double SpeedMS = 60.0, double Throttle = 0.5);

	/** Local sky direction at the owner's position (from the Cesium georeference). */
	FVector GetUpVector() const;

	UFUNCTION(BlueprintPure, Category = "Flight") double GetSpeedMS() const { return State.Speed; }
	UFUNCTION(BlueprintPure, Category = "Flight") double GetThrottle() const { return State.Throttle; }
	UFUNCTION(BlueprintPure, Category = "Flight") bool IsCrashed() const { return bCrashed; }
	UFUNCTION(BlueprintPure, Category = "Flight") bool IsStalling() const { return State.Speed < Params.StallSpeed; }
	UFUNCTION(BlueprintPure, Category = "Flight") FVector GetVelocity() const { return LastVelocityCm; }

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Flight")
	FArcadeFlightParams Params;

	UPROPERTY(BlueprintAssignable, Category = "Flight")
	FOnFlightCrashed OnCrashed;

private:
	FArcadeFlightState State;
	FArcadeFlightInput PendingInput;
	FVector LastVelocityCm = FVector::ZeroVector;
	bool bCrashed = false;
};
