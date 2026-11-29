#include "Aircraft/ArcadeFlightComponent.h"
#include "FlyBay.h"
#include "CesiumGeoreference.h"
#include "GameFramework/Actor.h"

UArcadeFlightComponent::UArcadeFlightComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PrePhysics;
}

void UArcadeFlightComponent::BeginPlay()
{
	Super::BeginPlay();
	State.Orientation = GetOwner()->GetActorQuat();
}

FVector UArcadeFlightComponent::GetUpVector() const
{
	const ACesiumGeoreference* Geo = ACesiumGeoreference::GetDefaultGeoreference(GetWorld());
	const FVector EarthCenter = Geo->TransformEarthCenteredEarthFixedPositionToUnreal(FVector::ZeroVector);
	return (GetOwner()->GetActorLocation() - EarthCenter).GetSafeNormal(UE_SMALL_NUMBER, FVector::UpVector);
}

void UArcadeFlightComponent::ResetFlight(const FTransform& Transform, double SpeedMS, double Throttle)
{
	State.Orientation = Transform.GetRotation();
	State.Speed = SpeedMS;
	State.Throttle = Throttle;
	PendingInput = FArcadeFlightInput();
	LastVelocityCm = FVector::ZeroVector;
	bCrashed = false;
	GetOwner()->SetActorTransform(Transform, false, nullptr, ETeleportType::ResetPhysics);
}

void UArcadeFlightComponent::TickComponent(float DeltaTime, ELevelTick TickType,
	FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	FArcadeFlightInput Input = PendingInput;
	PendingInput = FArcadeFlightInput();
	if (bCrashed)
	{
		return;
	}

	Input.Throttle = FMath::Clamp(Input.Throttle, -1.0, 1.0);
	Input.Pitch = FMath::Clamp(Input.Pitch, -1.0, 1.0);
	Input.Roll = FMath::Clamp(Input.Roll, -1.0, 1.0);
	Input.Yaw = FMath::Clamp(Input.Yaw, -1.0, 1.0);

	const FVector VelocityMS = FArcadeFlightModel::Step(Params, State, Input, GetUpVector(), DeltaTime);
	LastVelocityCm = VelocityMS * 100.0;

	AActor* Owner = GetOwner();
	FHitResult Hit;
	Owner->SetActorLocationAndRotation(
		Owner->GetActorLocation() + LastVelocityCm * DeltaTime, State.Orientation, /*bSweep*/ true, &Hit);

	if (Hit.bBlockingHit)
	{
		bCrashed = true;
		LastVelocityCm = FVector::ZeroVector;
		UE_LOG(LogFlyBay, Log, TEXT("Crashed into %s"), *GetNameSafe(Hit.GetActor()));
		OnCrashed.Broadcast(Hit);
	}
}
