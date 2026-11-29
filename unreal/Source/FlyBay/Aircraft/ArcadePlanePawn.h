#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Pawn.h"
#include "InputActionValue.h"
#include "ArcadePlanePawn.generated.h"

class UBoxComponent;
class UStaticMeshComponent;
class USpringArmComponent;
class UCameraComponent;
class UArcadeFlightComponent;
class UInputAction;
class UInputMappingContext;

/**
 * Player aircraft. Input actions and the mapping context are built in code, so no input
 * assets are needed. Keys: W/S throttle, arrows or mouse for pitch and roll, A/D yaw,
 * C camera, T/G time of day, R respawn, N next spawn point.
 */
UCLASS()
class FLYBAY_API AArcadePlanePawn : public APawn
{
	GENERATED_BODY()

public:
	AArcadePlanePawn();

	virtual void PawnClientRestart() override;
	virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
	virtual void BeginPlay() override;

	UArcadeFlightComponent* GetFlight() const { return Flight; }

	/** Mouse/stick pitch: true means mouse forward = nose down, as in real aircraft. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	bool bInvertPitch = true;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	float MouseSensitivity = 0.04f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	float RespawnDelay = 2.0f;

protected:
	UPROPERTY(VisibleAnywhere) TObjectPtr<UBoxComponent> Collision;
	UPROPERTY(VisibleAnywhere) TObjectPtr<UStaticMeshComponent> Fuselage;
	UPROPERTY(VisibleAnywhere) TObjectPtr<UStaticMeshComponent> Wing;
	UPROPERTY(VisibleAnywhere) TObjectPtr<UStaticMeshComponent> Tail;
	UPROPERTY(VisibleAnywhere) TObjectPtr<USpringArmComponent> ChaseArm;
	UPROPERTY(VisibleAnywhere) TObjectPtr<UCameraComponent> ChaseCamera;
	UPROPERTY(VisibleAnywhere) TObjectPtr<UCameraComponent> CockpitCamera;
	UPROPERTY(VisibleAnywhere) TObjectPtr<UArcadeFlightComponent> Flight;

private:
	void BuildInput();

	void OnThrottle(const FInputActionValue& V);
	void OnPitch(const FInputActionValue& V);
	void OnMousePitch(const FInputActionValue& V);
	void OnRoll(const FInputActionValue& V);
	void OnMouseRoll(const FInputActionValue& V);
	void OnYaw(const FInputActionValue& V);
	void OnToggleCamera();
	void OnTimeForward();
	void OnTimeBack();
	void OnRespawn();
	void OnNextSpawn();

	UFUNCTION() void HandleCrash(const FHitResult& Hit);
	void AdjustTime(double Hours);

	UPROPERTY() TObjectPtr<UInputMappingContext> Mapping;
	UPROPERTY() TObjectPtr<UInputAction> ThrottleAction;
	UPROPERTY() TObjectPtr<UInputAction> PitchAction;
	UPROPERTY() TObjectPtr<UInputAction> MousePitchAction;
	UPROPERTY() TObjectPtr<UInputAction> RollAction;
	UPROPERTY() TObjectPtr<UInputAction> MouseRollAction;
	UPROPERTY() TObjectPtr<UInputAction> YawAction;
	UPROPERTY() TObjectPtr<UInputAction> CameraAction;
	UPROPERTY() TObjectPtr<UInputAction> TimeForwardAction;
	UPROPERTY() TObjectPtr<UInputAction> TimeBackAction;
	UPROPERTY() TObjectPtr<UInputAction> RespawnAction;
	UPROPERTY() TObjectPtr<UInputAction> NextSpawnAction;

	FTimerHandle RespawnTimer;
};
